import type { FC } from "hono/jsx";

// A "Subscribe" button for a followed channel. It opens the channel on YouTube, in a new tab,
// with YouTube's own "Subscribe to this channel?" prompt already up (sub_confirmation=1): the
// reader confirms there, signed in to YouTube. Nothing about their account passes through here.
export const Subscribe: FC<{ id: string; name: string }> = ({ id, name }) => (
  <a class="yt-sub" href={`https://www.youtube.com/channel/${id}?sub_confirmation=1`} target="_blank" rel="noopener noreferrer" aria-label={`Subscribe to ${name} on YouTube`}>
    Subscribe
  </a>
);
