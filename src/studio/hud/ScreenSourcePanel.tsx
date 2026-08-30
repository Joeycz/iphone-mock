import { useRef } from "react";

export function ScreenSourcePanel({
  cover,
  source,
  onCoverChange,
  onImageFile,
  onVideoFile,
  onDemoCanvas,
  onRedTest,
}: {
  cover: boolean;
  source: string;
  onCoverChange: (cover: boolean) => void;
  onImageFile: (file: File) => void;
  onVideoFile: (file: File) => void;
  onDemoCanvas: () => void;
  onRedTest: () => void;
}) {
  const imageRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);

  return (
    <div className="screen-source-panel">
      <div className="screen-source-panel__title">Screen</div>
      <div className="screen-source-panel__source">{source}</div>
      <input
        ref={imageRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onImageFile(file);
        }}
      />
      <input
        ref={videoRef}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onVideoFile(file);
        }}
      />
      <div className="screen-source-panel__row">
        <button type="button" onClick={() => imageRef.current?.click()}>
          Image
        </button>
        <button type="button" onClick={() => videoRef.current?.click()}>
          Video
        </button>
      </div>
      <div className="screen-source-panel__row">
        <button type="button" onClick={onDemoCanvas}>
          Demo canvas
        </button>
        <button type="button" onClick={onRedTest}>
          Red test
        </button>
      </div>
      <div className="screen-source-panel__row">
        <button type="button" aria-pressed={cover} onClick={() => onCoverChange(true)}>
          Cover
        </button>
        <button type="button" aria-pressed={!cover} onClick={() => onCoverChange(false)}>
          Contain
        </button>
      </div>
    </div>
  );
}
