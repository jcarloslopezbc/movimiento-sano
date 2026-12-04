import type { PlayableVideo } from "./today-data";

// A signed embed (odd/tasks/e5-workout-session.md S6), 16:9.
export function Player({ video, lazy }: { video: PlayableVideo; lazy?: boolean }) {
  return (
    <div className="aspect-video w-full overflow-hidden rounded-xl bg-muted ring-1 ring-border">
      <iframe
        src={video.url}
        title={video.title}
        loading={lazy ? "lazy" : "eager"}
        allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        className="size-full border-0"
      />
    </div>
  );
}
