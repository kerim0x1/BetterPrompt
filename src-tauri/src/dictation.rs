// The WebView owns microphone permission and audio capture. Only this process
// handles credentials, TLS and the fixed Deepgram endpoint.
use crate::credentials;
use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use std::{sync::Mutex, time::Duration};
use tauri::{
    ipc::{InvokeBody, Request},
    Emitter, Manager, State, WebviewWindow,
};
use tokio::{
    sync::{mpsc, oneshot},
    time::{sleep_until, timeout, Instant},
};
use tokio_tungstenite::{
    connect_async,
    tungstenite::{
        client::IntoClientRequest,
        http::{header::AUTHORIZATION, HeaderValue},
        Error, Message,
    },
};
use zeroize::Zeroizing;

const NETWORK: &str = "voiceNetwork";
const CLOSE_STREAM: &str = r#"{"type":"CloseStream"}"#;
const FINAL_WAIT: Duration = Duration::from_secs(6);
const AUDIO_WAIT: Duration = Duration::from_secs(10);

#[derive(Default)]
pub struct Dictation(Mutex<Option<Session>>);

struct Session {
    id: String,
    audio: Option<mpsc::Sender<Vec<u8>>>,
    // Dropping this sender also cancels a connection still in the TLS handshake.
    _cancel: oneshot::Sender<()>,
}

impl Dictation {
    pub fn stop(&self, id: Option<&str>) -> bool {
        let Ok(mut slot) = self.0.lock() else {
            return false;
        };
        if slot
            .as_ref()
            .is_some_and(|s| id.is_none_or(|id| id == s.id))
        {
            slot.take();
            return true;
        }
        false
    }

    fn send(&self, id: &str, data: Option<&[u8]>) -> Result<(), &'static str> {
        let mut slot = self.0.lock().map_err(|_| NETWORK)?;
        let session = slot.as_mut().filter(|s| s.id == id).ok_or("cancelled")?;
        if let Some(data) = data {
            let tx = session.audio.as_ref().ok_or("cancelled")?;
            if data.is_empty() || data.len() > 256 * 1024 {
                return Err("voiceAudio");
            }
            tx.try_send(data.to_vec()).map_err(|_| NETWORK)?;
        } else {
            // Closing the queue flushes every queued frame before CloseStream.
            session.audio.take();
        }
        Ok(())
    }
}

#[derive(Clone, Serialize)]
struct Event<'a> {
    id: &'a str,
    kind: &'static str,
    text: &'a str,
}

fn request(
    language: &str,
    key: &[u8],
) -> Result<tokio_tungstenite::tungstenite::handshake::client::Request, &'static str> {
    if !matches!(language, "de" | "en" | "multi") {
        return Err("voiceLanguage");
    }
    // WebM/Opus carries its own codec and sample-rate information.
    let url = format!("wss://api.deepgram.com/v1/listen?model=nova-3&language={language}&punctuate=true&smart_format=true&interim_results=true&endpointing=200");
    let mut request = url.into_client_request().map_err(|_| NETWORK)?;
    let mut auth = Zeroizing::new(b"Token ".to_vec());
    auth.extend_from_slice(key);
    let mut header = HeaderValue::from_bytes(&auth).map_err(|_| "voiceKeyInvalid")?;
    header.set_sensitive(true);
    request.headers_mut().insert(AUTHORIZATION, header);
    Ok(request)
}

fn connect_error(error: Error) -> &'static str {
    match error {
        Error::Http(response) => match response.status().as_u16() {
            401 | 403 => "voiceKeyInvalid",
            402 => "voiceCredit",
            429 => "voiceLimit",
            400 => "voiceLanguage",
            _ => NETWORK,
        },
        _ => NETWORK,
    }
}

fn parse_result(value: &serde_json::Value) -> Option<(&'static str, &str)> {
    if value["type"] != "Results" {
        return None;
    }
    let text = value
        .pointer("/channel/alternatives/0/transcript")?
        .as_str()?
        .trim();
    // speech_final marks a pause. Only is_final commits this particular segment.
    let kind = if value["is_final"].as_bool()? {
        "final"
    } else {
        "interim"
    };
    Some((kind, text))
}

async fn stream(
    language: String,
    key: Zeroizing<Vec<u8>>,
    mut audio: mpsc::Receiver<Vec<u8>>,
    emit: impl Fn(&'static str, &str) -> Result<(), &'static str>,
) -> Result<(), &'static str> {
    let request = request(&language, &key)?;
    drop(key);
    let (mut socket, _) = timeout(Duration::from_secs(10), connect_async(request))
        .await
        .map_err(|_| "voiceTimeout")?
        .map_err(connect_error)?;
    emit("ready", "")?;
    let mut finishing = false;
    let mut deadline = Instant::now() + AUDIO_WAIT;
    loop {
        tokio::select! {
            _ = sleep_until(deadline) => return Err(if finishing { "voiceTimeout" } else { "voiceAudio" }),
            frame = audio.recv(), if !finishing => {
                let message = if let Some(bytes) = frame {
                    deadline = Instant::now() + AUDIO_WAIT;
                    Message::Binary(bytes.into())
                } else {
                    finishing = true;
                    deadline = Instant::now() + FINAL_WAIT;
                    Message::Text(CLOSE_STREAM.into())
                };
                timeout(Duration::from_secs(4), socket.send(message)).await
                    .map_err(|_| "voiceTimeout")?.map_err(|_| NETWORK)?;
            }
            incoming = socket.next() => match incoming {
                Some(Ok(Message::Text(data))) => {
                    let value: serde_json::Value = serde_json::from_str(&data).map_err(|_| NETWORK)?;
                    match value["type"].as_str() {
                        Some("Metadata") if finishing => return Ok(()),
                        Some("Error") => return Err(NETWORK),
                        _ => if let Some((kind, text)) = parse_result(&value) {
                            emit(kind, text)?;
                        },
                    }
                }
                Some(Ok(Message::Close(frame))) => {
                    return if finishing && frame.is_none_or(|f| u16::from(f.code) == 1000) {
                        Ok(())
                    } else { Err(NETWORK) };
                }
                None | Some(Err(Error::ConnectionClosed)) if finishing => return Ok(()),
                Some(Err(_)) | None => return Err(NETWORK),
                _ => {}
            }
        }
    }
}

#[tauri::command]
pub fn dictation_begin(
    window: WebviewWindow,
    state: State<'_, Dictation>,
    id: String,
    language: String,
) -> Result<(), &'static str> {
    if id.is_empty() || id.len() > 64 || !window.is_visible().unwrap_or(false) {
        return Err("cancelled");
    }
    let key = credentials::deepgram(window.app_handle())?;
    let (tx, rx) = mpsc::channel(32);
    let (cancel, stopped) = oneshot::channel();
    {
        let mut slot = state.0.lock().map_err(|_| NETWORK)?;
        if slot.is_some() {
            return Err("voiceBusy");
        }
        *slot = Some(Session {
            id: id.clone(),
            audio: Some(tx),
            _cancel: cancel,
        });
    }
    tauri::async_runtime::spawn(async move {
        let emit = |kind, text: &str| {
            window
                .emit(
                    "dictation-event",
                    Event {
                        id: &id,
                        kind,
                        text,
                    },
                )
                .map_err(|_| "cancelled")
        };
        let result = tokio::select! {
            biased;
            _ = stopped => return,
            result = stream(language, key, rx, emit) => result,
        };
        // A cancelled or superseded session cannot end the next dictation.
        if window.state::<Dictation>().stop(Some(&id)) {
            let _ = match result {
                Ok(()) => emit("done", ""),
                Err(code) => emit("error", code),
            };
        }
    });
    Ok(())
}

#[tauri::command]
pub fn dictation_audio(
    state: State<'_, Dictation>,
    request: Request<'_>,
) -> Result<(), &'static str> {
    let id = request
        .headers()
        .get("x-dictation-id")
        .and_then(|v| v.to_str().ok())
        .ok_or("cancelled")?;
    let InvokeBody::Raw(data) = request.body() else {
        return Err("voiceAudio");
    };
    state.send(id, Some(data))
}

#[tauri::command]
pub fn dictation_finish(state: State<'_, Dictation>, id: String) -> Result<(), &'static str> {
    state.send(&id, None)
}

#[tauri::command]
pub fn dictation_cancel(state: State<'_, Dictation>, id: String) {
    state.stop(Some(&id));
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn connects_only_to_deepgram_without_secret_in_url() {
        let req = request("de", b"test-only").unwrap();
        assert_eq!(req.uri().host(), Some("api.deepgram.com"));
        assert_eq!(req.uri().scheme_str(), Some("wss"));
        assert!(!req.uri().to_string().contains("test-only"));
        assert!(req.headers()[AUTHORIZATION].is_sensitive());
        assert!(request("de&callback=elsewhere", b"test-only").is_err());
    }

    #[test]
    fn commits_final_segments_independently_of_endpointing() {
        let mut value = json!({"type":"Results", "speech_final": true, "is_final": false,
            "channel":{"alternatives":[{"transcript":" Guten Tag "}] }});
        assert_eq!(parse_result(&value), Some(("interim", "Guten Tag")));
        value["speech_final"] = json!(false);
        value["is_final"] = json!(true);
        assert_eq!(parse_result(&value), Some(("final", "Guten Tag")));
        value["channel"]["alternatives"] = json!([]);
        assert!(parse_result(&value).is_none());
    }

    #[tokio::test]
    async fn stale_frames_and_cancels_cannot_affect_next_session() {
        let (tx, mut rx) = mpsc::channel(3);
        let (kill, stop) = oneshot::channel();
        let state = Dictation(Mutex::new(Some(Session {
            id: "current".into(),
            audio: Some(tx),
            _cancel: kill,
        })));
        assert!(!state.stop(Some("previous")));
        assert!(state.send("previous", Some(&[3])).is_err());
        assert!(state.send("current", Some(&[])).is_err());
        state.send("current", Some(&[1])).unwrap();
        state.send("current", Some(&[2])).unwrap();
        state.send("current", None).unwrap();
        assert!(state.send("current", Some(&[4])).is_err());
        assert_eq!(rx.recv().await, Some(vec![1]));
        assert_eq!(rx.recv().await, Some(vec![2]));
        assert_eq!(rx.recv().await, None);
        assert!(state.stop(None));
        assert!(stop.await.is_err());
    }

    #[cfg(feature = "personal-key")]
    #[tokio::test]
    #[ignore = "Sends only the synthetic German WebM test fixture to Deepgram and uses account credit"]
    async fn live_deepgram_synthetic_german() {
        let fixture = std::fs::read("../.local/synthetic-german.webm").unwrap();
        let (tx, rx) = mpsc::channel(32);
        for bytes in fixture.chunks(16_384) {
            tx.try_send(bytes.to_vec()).unwrap();
        }
        drop(tx);
        let transcript = Mutex::new(String::new());
        stream("de".into(), credentials::test_preset(), rx, |kind, text| {
            if kind == "final" {
                transcript.lock().unwrap().push_str(text);
            }
            Ok(())
        })
        .await
        .unwrap();
        assert!(transcript.lock().unwrap().to_lowercase().contains("berlin"));
    }
}
