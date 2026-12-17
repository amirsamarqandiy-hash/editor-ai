
import { useEffect, useRef, useState } from "react";
import "./App.css";

type MediaItem = {
  id: string;
  name: string;
  url: string;
  file: File;
  type: "video" | "audio";
};

type Clip = {
  id: string;
  mediaId: string;
};

function App() {
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState("");
  const [videoClips, setVideoClips] = useState<Clip[]>([]);
  const [audioClips, setAudioClips] = useState<Clip[]>([]);
  const [movieMode, setMovieMode] = useState(false);
  const [ratio, setRatio] = useState("16:9");
  const [duration, setDuration] = useState("10");
  const [prompt, setPrompt] = useState("");
  const [script, setScript] = useState("");
  const [messages, setMessages] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState("Media Library");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRef = useRef<MediaItem[]>([]);

  const videos = media.filter((item) => item.type === "video");
  const audios = media.filter((item) => item.type === "audio");

  const selectedVideo = videos.find(
    (item) => item.id === selectedVideoId
  );

  useEffect(() => {
    mediaRef.current = media;
  }, [media]);

  useEffect(() => {
    return () => {
      mediaRef.current.forEach((item) => {
        URL.revokeObjectURL(item.url);
      });
    };
  }, []);

  // Upload multiple videos and audio files
  function uploadFiles(files: FileList | null) {
    if (!files) return;

    const newItems: MediaItem[] = Array.from(files)
      .filter(
        (file) =>
          file.type.startsWith("video/") ||
          file.type.startsWith("audio/")
      )
      .map((file) => ({
        id: crypto.randomUUID(),
        name: file.name,
        url: URL.createObjectURL(file),
        file,
        type: file.type.startsWith("video/")
          ? "video"
          : "audio",
      }));

    if (newItems.length === 0) return;

    setMedia((old) => [...old, ...newItems]);

    // Automatically open the first uploaded video
    const firstVideo = newItems.find(
      (item) => item.type === "video"
    );

    if (firstVideo && !selectedVideoId) {
      setSelectedVideoId(firstVideo.id);
    }
  }

  // Add media to the end of its timeline
  function addToTimeline(item: MediaItem) {
    const newClip: Clip = {
      id: crypto.randomUUID(),
      mediaId: item.id,
    };

    if (item.type === "video") {
      setVideoClips((old) => [...old, newClip]);
    } else {
      setAudioClips((old) => [...old, newClip]);
    }
  }

  // Remove a media file and its timeline clips
  function removeMedia(item: MediaItem) {
    const confirmed = window.confirm(
      `"${item.name}" faylini o‘chirmoqchimisiz?`
    );

    if (!confirmed) return;

    URL.revokeObjectURL(item.url);

    setMedia((old) => {
      const remaining = old.filter((m) => m.id !== item.id);

      if (selectedVideoId === item.id) {
        const nextVideo = remaining.find(
          (m) => m.type === "video"
        );
        setSelectedVideoId(nextVideo?.id || "");
      }

      return remaining;
    });

    setVideoClips((old) =>
      old.filter((clip) => clip.mediaId !== item.id)
    );

    setAudioClips((old) =>
      old.filter((clip) => clip.mediaId !== item.id)
    );
  }

  // Drag media from library to timeline
  function handleMediaDrop(
    event: React.DragEvent<HTMLDivElement>,
    track: "video" | "audio"
  ) {
    event.preventDefault();

    const mediaId = event.dataTransfer.getData("mediaId");
    const item = media.find((m) => m.id === mediaId);

    if (!item || item.type !== track) return;

    addToTimeline(item);
  }

  // Reorder clips by dragging
  function reorderClips(
    event: React.DragEvent<HTMLDivElement>,
    targetId: string,
    track: "video" | "audio"
  ) {
    event.preventDefault();
    event.stopPropagation();

    const draggedId = event.dataTransfer.getData("clipId");

    if (!draggedId || draggedId === targetId) return;

    const setter =
      track === "video" ? setVideoClips : setAudioClips;

    setter((old) => {
      const from = old.findIndex((c) => c.id === draggedId);
      const to = old.findIndex((c) => c.id === targetId);

      if (from < 0 || to < 0) return old;

      const updated = [...old];
      const [moved] = updated.splice(from, 1);
      updated.splice(to, 0, moved);

      return updated;
    });
  }

  // Mobile clip ordering
  function moveClip(
    clipId: string,
    track: "video" | "audio",
    direction: -1 | 1
  ) {
    const setter =
      track === "video" ? setVideoClips : setAudioClips;

    setter((old) => {
      const index = old.findIndex((c) => c.id === clipId);
      const nextIndex = index + direction;

      if (index < 0 || nextIndex < 0 || nextIndex >= old.length) {
        return old;
      }

      const updated = [...old];
      [updated[index], updated[nextIndex]] = [
        updated[nextIndex],
        updated[index],
      ];

      return updated;
    });
  }

  function removeClip(clipId: string, track: "video" | "audio") {
    if (track === "video") {
      setVideoClips((old) =>
        old.filter((clip) => clip.id !== clipId)
      );
    } else {
      setAudioClips((old) =>
        old.filter((clip) => clip.id !== clipId)
      );
    }
  }

  function getMediaName(mediaId: string) {
    return media.find((item) => item.id === mediaId)?.name || "Media";
  }

  function sendPrompt() {
    if (!prompt.trim()) return;

    setMessages((old) => [...old, prompt.trim()]);
    setPrompt("");
  }

  async function copyScript() {
    try {
      await navigator.clipboard.writeText(script);
      alert("Matn nusxalandi!");
    } catch {
      alert("Matnni nusxalash amalga oshmadi.");
    }
  }

  return (
    <div className="app">

      {/* TOP BAR */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">E</div>
          <div>
            <h2>EDITORA<span> AI</span></h2>
            <small>AI VIDEO STUDIO</small>
          </div>
        </div>

        <div className="project-name">Untitled Project</div>

        <div className="top-actions">
          <span className="save-status">● Local project</span>
          <button
            className="export-btn"
            onClick={() =>
              alert("Haqiqiy video eksport tizimini keyingi bosqichda ulaymiz.")
            }
          >
            Export video ↗
          </button>
        </div>
      </header>

      {/* MAIN WORKSPACE */}
      <div className="workspace">

        {/* LEFT: MEDIA LIBRARY */}
        <aside className="media-sidebar">
          <div className="media-sidebar-heading">
            <div>
              <h3>Media Library</h3>
              <p>{media.length} uploaded files</p>
            </div>

            <button
              className="import-btn"
              onClick={() => fileInputRef.current?.click()}
              title="Import media"
            >
              +
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="video/*,audio/*"
              multiple
              hidden
              onChange={(event) => {
                uploadFiles(event.target.files);
                event.target.value = "";
              }}
            />
          </div>

          <div className="media-category">
            <span>VIDEOS</span>
            <span>{videos.length}</span>
          </div>

          <div className="media-list">
            {videos.length === 0 && (
              <div className="media-sidebar-empty">
                <span>▤</span>
                <p>No videos yet</p>
                <button onClick={() => fileInputRef.current?.click()}>
                  Upload videos
                </button>
              </div>
            )}

            {videos.map((item, index) => (
              <div
                key={item.id}
                className={`media-item ${
                  selectedVideoId === item.id ? "selected" : ""
                }`}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData("mediaId", item.id);
                  event.dataTransfer.effectAllowed = "copy";
                }}
              >
                <button
                  className="media-select"
                  onClick={() => setSelectedVideoId(item.id)}
                >
                  <div className="media-thumbnail">
                    <video
                      src={item.url}
                      muted
                      preload="metadata"
                    />
                    <span className="media-index">{index + 1}</span>
                  </div>

                  <span className="media-name" title={item.name}>
                    {item.name}
                  </span>
                </button>

                <div className="media-actions">
                  <button
                    title="Add to timeline"
                    onClick={() => addToTimeline(item)}
                  >
                    +
                  </button>

                  <button
                    title="Remove video"
                    onClick={() => removeMedia(item)}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="media-category audio-category">
            <span>AUDIO</span>
            <span>{audios.length}</span>
          </div>

          <div className="audio-library">
            {audios.map((item) => (
              <div className="audio-library-item" key={item.id}>
                <span className="audio-icon">♫</span>
                <span className="media-name" title={item.name}>
                  {item.name}
                </span>

                <button
                  title="Add audio to timeline"
                  onClick={() => addToTimeline(item)}
                >
                  +
                </button>

                <button
                  title="Remove audio"
                  onClick={() => removeMedia(item)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <button
            className="sidebar-upload"
            onClick={() => fileInputRef.current?.click()}
          >
            + Import media
          </button>
        </aside>

        {/* CENTER: EDITOR */}
        <main className="main-area">

          <div className="toolbar">
            <div>
              <h3>Video Editor</h3>
              <span className="toolbar-subtitle">
                Create something amazing
              </span>
            </div>

            <select
              value={ratio}
              onChange={(event) => setRatio(event.target.value)}
              aria-label="Video aspect ratio"
            >
              <option value="16:9">16:9</option>
              <option value="9:16">9:16</option>
              <option value="1:1">1:1</option>
            </select>
          </div>

          {/* PREVIEW */}
          <section className="preview-area">
            <div className="preview-top">
              <span>PREVIEW</span>
              <span className="preview-status">
                {selectedVideo ? "Video selected" : "No video selected"}
              </span>
            </div>

            <div
              className={`video-screen ${
                ratio === "9:16" ? "vertical" : ""
              } ${ratio === "1:1" ? "square" : ""}`}
            >
              {selectedVideo ? (
                <video
                  key={selectedVideo.id}
                  src={selectedVideo.url}
                  controls
                  playsInline
                />
              ) : (
                <div className="empty-preview">
                  <div className="upload-symbol">▶</div>
                  <h3>Your preview will appear here</h3>
                  <p>Upload a video and select it from Media Library.</p>
                  <button onClick={() => fileInputRef.current?.click()}>
                    Upload video
                  </button>
                </div>
              )}
            </div>

            <div className="preview-caption">
              {selectedVideo
                ? selectedVideo.name
                : "No video selected"}
            </div>
          </section>

          {/* TIMELINE */}
          <section className="timeline-section">
            <div className="timeline-heading">
              <div>
                <h3>Timeline</h3>
                <span>Arrange your clips in sequence</span>
              </div>

              <span className="timeline-count">
                {videoClips.length} video · {audioClips.length} audio
              </span>
            </div>

            <div className="timeline-ruler">
              {["00:00", "00:05", "00:10", "00:15", "00:20", "00:25"].map(
                (time) => (
                  <span key={time}>{time}</span>
                )
              )}
            </div>

            {/* VIDEO TRACK */}
            <div
              className="track-row"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => handleMediaDrop(event, "video")}
            >
              <div className="track-label">
                <span>▣</span>
                VIDEO
              </div>

              <div className="track-content">
                {videoClips.length === 0 ? (
                  <div className="track-empty">
                    Drag videos here or use the + button
                  </div>
                ) : (
                  videoClips.map((clip, index) => (
                    <div
                      key={clip.id}
                      className="timeline-clip video-clip"
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData("clipId", clip.id);
                        event.dataTransfer.setData("clipTrack", "video");
                      }}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => {
                        if (
                          event.dataTransfer.getData("clipTrack") === "video"
                        ) {
                          reorderClips(event, clip.id, "video");
                        }
                      }}
                    >
                      <span className="clip-number">{index + 1}</span>
                      <span className="clip-name">
                        {getMediaName(clip.mediaId)}
                      </span>

                      <div className="clip-controls">
                        <button
                          title="Move left"
                          onClick={() => moveClip(clip.id, "video", -1)}
                          disabled={index === 0}
                        >
                          ‹
                        </button>

                        <button
                          title="Move right"
                          onClick={() => moveClip(clip.id, "video", 1)}
                          disabled={index === videoClips.length - 1}
                        >
                          ›
                        </button>

                        <button
                          title="Remove clip"
                          onClick={() => removeClip(clip.id, "video")}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* AUDIO TRACK */}
            <div
              className="track-row"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => handleMediaDrop(event, "audio")}
            >
              <div className="track-label">
                <span>♫</span>
                AUDIO
              </div>

              <div className="track-content">
                {audioClips.length === 0 ? (
                  <div className="track-empty audio-empty">
                    Drag audio here or use the + button
                  </div>
                ) : (
                  audioClips.map((clip, index) => (
                    <div
                      key={clip.id}
                      className="timeline-clip audio-clip"
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData("clipId", clip.id);
                        event.dataTransfer.setData("clipTrack", "audio");
                      }}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => {
                        if (
                          event.dataTransfer.getData("clipTrack") === "audio"
                        ) {
                          reorderClips(event, clip.id, "audio");
                        }
                      }}
                    >
                      <span className="clip-number">{index + 1}</span>
                      <span className="clip-name">
                        {getMediaName(clip.mediaId)}
                      </span>

                      <div className="clip-controls">
                        <button
                          title="Move left"
                          onClick={() => moveClip(clip.id, "audio", -1)}
                          disabled={index === 0}
                        >
                          ‹
                        </button>

                        <button
                          title="Move right"
                          onClick={() => moveClip(clip.id, "audio", 1)}
                          disabled={index === audioClips.length - 1}
                        >
                          ›
                        </button>

                        <button
                          title="Remove audio clip"
                          onClick={() => removeClip(clip.id, "audio")}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="timeline-hint">
              Computer: drag clips to reorder. Phone: use ‹ and › buttons.
            </div>
          </section>
        </main>

        {/* RIGHT: AI ASSISTANT */}
        <aside className="ai-panel">
          <div className="panel-heading">
            <h3>✧ AI Assistant</h3>
            <p>Your intelligent editing partner</p>
          </div>

          <div className="movie-switch">
            <div>
              <strong>AI Movie Narrator</strong>
              <p>Movie explanation mode</p>
            </div>

            <button
              className={`switch ${movieMode ? "on" : ""}`}
              onClick={() => setMovieMode(!movieMode)}
              aria-label="Toggle movie narrator"
            >
              <span />
            </button>
          </div>

          {movieMode && (
            <div className="movie-settings">
              <label>Target video duration</label>

              <select
                value={duration}
                onChange={(event) => setDuration(event.target.value)}
              >
                <option value="10">10 minutes</option>
                <option value="20">20 minutes</option>
                <option value="30">30 minutes</option>
              </select>

              <p>Target: {duration} minutes</p>
            </div>
          )}

          <div className="chat-messages">
            {messages.length === 0 ? (
              <div className="assistant-welcome">
                <div className="assistant-star">✧</div>
                <h3>What would you like to create?</h3>
                <p>
                  Describe your editing idea. Your AI editing
                  assistant will help you plan it.
                </p>

                <div className="suggestion">
                  Make my video more cinematic
                </div>

                <div className="suggestion">
                  Create a short highlight video
                </div>
              </div>
            ) : (
              messages.map((message, index) => (
                <div className="user-message" key={index}>
                  {message}
                </div>
              ))
            )}
          </div>

          <div className="prompt-area">
            <textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="Describe your edit..."
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  sendPrompt();
                }
              }}
            />

            <button onClick={sendPrompt}>↑</button>
          </div>

          {movieMode && (
            <div className="script-tools">
              <h3>AI Narration Script</h3>

              <textarea
                value={script}
                onChange={(event) => setScript(event.target.value)}
                placeholder="Your narration script will appear here..."
              />

              <div className="script-buttons">
                <button onClick={copyScript}>Copy script</button>

                <button
                  onClick={() =>
                    window.open("https://elevenlabs.io/", "_blank")
                  }
                >
                  Open ElevenLabs ↗
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default App;
