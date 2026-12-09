// A signed embed of a review video (odd/tasks/e15-technique-review.md S4), 16:9.
export function ReviewPlayer({ url, title }: { url: string; title: string }) {
  return (
    <div className="aspect-video w-full overflow-hidden rounded-xl bg-muted ring-1 ring-border">
      <iframe
        src={url}
        title={title}
        loading="lazy"
        allow="accelerometer; gyroscope; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        className="size-full border-0"
      />
    </div>
  );
}
