// The YouTube API exposes each subscribed channel's uploads separately.
// Keep the combined view in this session only. No account data goes into
// local storage, the URL, the service worker or the thumbnail requests.
export const pageSize = 24;
const channelID = id => typeof id === "string" && /^UC[\w-]{22}$/.test(id);
const listID = id => typeof id === "string" && /^[\w-]{10,80}$/.test(id);

function nextPage(page, used) {
  const token = page.nextPageToken;
  if (!token) return "";
  if (typeof token !== "string" || token.length > 2048 || used.has(token)) throw new Error("pagination");
  used.add(token);
  return token;
}

function fromUpload(item, source) {
  const details = item?.contentDetails;
  const snippet = item?.snippet;
  const id = details?.videoId ?? snippet?.resourceId?.videoId;
  // snippet.publishedAt dates the playlist entry. It can differ from the
  // publication time of the video, particularly after a premiere.
  const published = details?.videoPublishedAt;
  if (typeof id !== "string" || !/^[\w-]{11}$/.test(id) || typeof published !== "string" ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(published) ||
      !Number.isFinite(Date.parse(published)) || item.status?.privacyStatus === "private" ||
      typeof snippet?.title !== "string" || !snippet.title.trim() ||
      /^(?:Private|Deleted) video$/.test(snippet.title)) return;
  const owner = snippet.videoOwnerChannelTitle || snippet.channelTitle;
  return { id, title: snippet.title, channel: typeof owner === "string" && owner ? owner : source.name,
    time: Date.parse(published) };
}

async function sources(read, signal, progress) {
  const names = new Map(), used = new Set(), lists = new Map();
  let next = "";
  do {
    const page = await read("subscriptions", "", next);
    signal.throwIfAborted();
    for (const item of page.items) {
      const id = item?.snippet?.resourceId?.channelId;
      if (channelID(id)) names.set(id, String(item.snippet.title || ""));
    }
    progress(0, names.size);
    next = nextPage(page, used);
  } while (next);

  const channels = [...names.keys()];
  for (let i = 0; i < channels.length; i += 50) {
    const ids = channels.slice(i, i + 50);
    const page = await read("feedLists", ids.join(","));
    signal.throwIfAborted();
    for (const item of page.items) {
      const id = item?.contentDetails?.relatedPlaylists?.uploads;
      if (listID(id) && ids.includes(item.id)) {
        lists.set(id, { id, name: names.get(item.id), next: "", used: new Set(), before: Infinity });
      }
    }
  }
  return { sources: [...lists.values()], skipped: channels.length - lists.size };
}

const chronological = (a, b) => b.time - a.time || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// Fetch a page from every channel once. For later pages only advance the
// channels whose next upload could still be newer than the last visible row.
export class SubscriptionFeed {
  #sources;
  #skipped = 0;
  #videos = new Map();

  async page(index, read, signal, progress) {
    if (!this.#sources) {
      const result = await sources(read, signal, progress);
      signal.throwIfAborted();
      this.#sources = result.sources;
      this.#skipped = result.skipped;
    }
    const start = index * pageSize;
    const end = start + pageSize;
    let sorted = [...this.#videos.values()].sort(chronological);
    for (;;) {
      signal.throwIfAborted();
      const last = sorted[end - 1]?.time ?? -Infinity;
      const queue = this.#sources.filter(stream => stream.next !== null && stream.before >= last);
      if (!queue.length) break;
      const total = queue.length;
      let done = 0;
      const worker = async () => {
        while (queue.length) {
          signal.throwIfAborted();
          const stream = queue.shift();
          try {
            const page = await read("feedItems", stream.id, stream.next);
            signal.throwIfAborted();
            const next = nextPage(page, stream.used);
            let before = Infinity;
            for (const item of page.items) {
              const video = fromUpload(item, stream);
              if (!video) continue;
              before = Math.min(before, video.time);
              const old = this.#videos.get(video.id);
              if (!old || old.time < video.time) this.#videos.set(video.id, video);
            }
            stream.before = Math.min(before, stream.before);
            stream.next = next || null;
          } catch (error) {
            signal.throwIfAborted();
            if (error.fatal) throw error;
            stream.next = null;
            this.#skipped++;
          }
          progress(++done, total);
        }
      };
      await Promise.all(Array.from({ length: Math.min(total, 4) }, worker));
      sorted = [...this.#videos.values()].sort(chronological);
    }
    return { videos: sorted.slice(start, end), skipped: this.#skipped,
      more: sorted.length > end || this.#sources.some(stream => stream.next !== null) };
  }
}
