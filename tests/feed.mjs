import assert from "node:assert/strict";
import { SubscriptionFeed, pageSize } from "../web/feed.mjs";

const signal = new AbortController().signal;
const channel = n => "UC" + String(n).padStart(22, "0");
const uploads = n => "UU" + String(n).padStart(22, "0");
const sub = n => ({ snippet: { resourceId: { channelId: channel(n) }, title: "Channel " + n } });
const list = n => ({ id: channel(n), contentDetails: { relatedPlaylists: { uploads: uploads(n) } } });
const video = (n, date) => ({ snippet: { title: "Video " + n, publishedAt: "2001-01-01T00:00:00Z" },
  contentDetails: { videoId: String(n).padStart(11, "0"), videoPublishedAt: date } });

const feed = new SubscriptionFeed(), calls = [];
async function read(type, key, page) {
  calls.push([type, key, page]);
  if (type === "subscriptions") {
    return page ? { items: [sub(2), sub(3), sub(1)] } : { items: [sub(1)], nextPageToken: "page 2" };
  }
  if (type === "feedLists") {
    assert.equal(key, [1, 2, 3].map(channel).join(","));
    return { items: [list(2), list(3), list(1)] };
  }
  assert.equal(type, "feedItems");
  if (key === uploads(3)) throw new Error("playlistNotFound");
  if (key === uploads(2)) return { items: [
    video(1, "2024-12-31T23:59:58Z"), video(2, "2025-01-01T00:00:00Z"),
    video(3, "2024-12-31T23:30:00-03:00"), video(4, "bad"),
    { ...video(5, "2026-01-01T00:00:00Z"), status: { privacyStatus: "private" } },
  ] };
  return { items: [video(2, "2025-01-01T00:00:00Z"), video(6, "2025-01-01T00:00:00.600Z")] };
}
const result = await feed.page(0, read, signal, () => {});
assert.deepEqual(result.videos.map(item => +item.id), [3, 6, 2, 1]);
assert.equal(result.videos[0].channel, "Channel 2");
assert.equal(result.skipped, 1);
assert.equal(result.more, false);
assert.equal(calls.length, 6);
assert.deepEqual(await feed.page(0, read, signal, () => {}), result);
assert.equal(calls.length, 6, "returning to the feed must not use extra quota");

const history = new SubscriptionFeed();
const uploadsRead = [];
async function older(type, key, page) {
  if (type === "subscriptions") return { items: [sub(1), sub(2)] };
  if (type === "feedLists") return { items: [list(1), list(2)] };
  uploadsRead.push([key, page]);
  const start = key === uploads(2) ? 360 : page ? 50 : 0;
  return { items: Array.from({ length: 50 }, (_, i) =>
    video(start + i, new Date(Date.UTC(2025, 0, 1, 0, -start - i)).toISOString())),
    nextPageToken: page ? undefined : "older" };
}
const first = await history.page(0, older, signal, () => {});
assert.equal(first.more, true);
assert.equal(first.videos.length, pageSize);
assert.equal(uploadsRead.length, 2);
const third = await history.page(2, older, signal, () => {});
assert.deepEqual(third.videos.map(item => +item.id), Array.from({ length: pageSize }, (_, i) => i + 2 * pageSize));
assert.equal(uploadsRead.length, 3);
assert.deepEqual(uploadsRead.at(-1), [uploads(1), "older"]);
assert.deepEqual(await history.page(0, older, signal, () => {}), first);

let active = 0, peak = 0;
const batches = [];
await new SubscriptionFeed().page(0, async (type, key, page) => {
  if (type === "subscriptions") return page ? { items: [sub(50)] } :
    { items: Array.from({ length: 50 }, (_, i) => sub(i)), nextPageToken: "more" };
  if (type === "feedLists") {
    const ids = key.split(",");
    batches.push(ids.length);
    return { items: ids.map(id => list(+id.slice(2))) };
  }
  peak = Math.max(peak, ++active);
  await Promise.resolve();
  active--;
  return { items: [] };
}, signal, () => {});
assert.deepEqual(batches, [50, 1]);
assert.equal(peak, 4);

const canceled = new AbortController();
await assert.rejects(() => new SubscriptionFeed().page(0, async () => {
  canceled.abort();
  return { items: [sub(1)] };
}, canceled.signal, () => {}), { name: "AbortError" });
await assert.rejects(() => new SubscriptionFeed().page(0, async () =>
  ({ items: [sub(1)], nextPageToken: "loop" }), signal, () => {}), /pagination/);
await assert.rejects(() => new SubscriptionFeed().page(0, async (type, ...args) => {
  if (type === "feedItems") throw Object.assign(new Error("quotaExceeded"), { fatal: true });
  return read(type, ...args);
}, signal, () => {}), /quotaExceeded/);
assert.deepEqual((await new SubscriptionFeed().page(0, async () => ({ items: [] }), signal, () => {})).videos, []);
console.log("Subscriptions, ordering, deduplication, lazy pages, missing channels, quotas and cancellation passed.");
