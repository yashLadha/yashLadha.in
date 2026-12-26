---
layout: "../../layouts/BlogPost.astro"
title: "librdkafka Consumer Fetching Once a Second: Fix fetch.queue.backoff.ms"
description: "A librdkafka consumer that stalls with 'Fetch backoff for 1000ms: Local: Queue full' is waiting on a timer. One setting took mine from 389k to 1.48M msg/s."
pubDate: "Dec 26 2026"
heroImage: "/blog-assets/librdkafka-fetch-backoff/hero.svg"
---

My Rust consumer was reading 390k messages a second from a topic that Java read at 5.6M. It used less than half a core, and the count for each second jumped around: 457k, 571k, 400k, then 53k.

It spent most of each second waiting for a timer. If your consumer does the same, try this first:

```properties
fetch.queue.backoff.ms=10
```

On my benchmark that one line gave 1.48M messages a second, 3.8 times more. The setting needs librdkafka 2.2.0 or later. It is a librdkafka setting, so it also applies to the clients built on it, such as `rdkafka` for Rust and `confluent-kafka` for Python.

## Check that you have this problem

Set `debug=fetch` on the consumer, run it for a few seconds and look for this line:

```
Fetch backoff for 1000ms: Local: Queue full
```

In Rust you also need a logger, for example `env_logger` with `RUST_LOG=librdkafka=trace`. Without one you see nothing. Turn `debug` off afterwards, because it logs a lot.

The line alone is not proof. If your application is slower than the network, it also fills the queue, and a shorter timer will not help. You have this problem if you see the line and your `poll()` loop has nothing to read for part of each second.

## Why it stops

librdkafka fetches messages in the background and keeps them in a local queue. Your `poll()` call reads from that queue.

When the queue reaches one of these limits, librdkafka stops fetching:

- `queued.min.messages`: 100,000 messages by default.
- `queued.max.messages.kbytes`: 64 MB by default.

In a normal group consumer all partitions share one queue, so each limit is for the whole consumer.

librdkafka does not start again as soon as the queue has space. It waits for `fetch.queue.backoff.ms`, which is **1000 ms** by default.

My messages were 100 bytes, so 100,000 of them is only about 10 MB. The application read that in under 100 ms, then had nothing to do until the timer ended. The Java client has no such timer. It fetches again as soon as you have read what it buffered.

You can also hit this at a much lower message rate if you made the queue small to save memory. The [original bug report](https://github.com/confluentinc/librdkafka/issues/2879) came from a consumer with a 25 KB queue. It fetched 25 KB, waited a second, and fetched 25 KB again.

## What I measured

One consumer, 100-byte messages, 6 partitions, 10 million messages, librdkafka 2.12.1, one run per row:

| Setting | Messages per second | CPU cores |
|---|---:|---:|
| Defaults (1000 ms) | 389k | 0.46 |
| `fetch.queue.backoff.ms=100` | 1,338k | 1.54 |
| `fetch.queue.backoff.ms=10` | 1,480k | 1.85 |
| `fetch.queue.backoff.ms=0` | 948k | 1.51 |
| `queued.min.messages=1000000` | 1,103k | 1.37 |

Do not set it to 0. That was slower than 10 ms, probably because librdkafka then checks the full queue again and again.

The consumer uses more CPU because it reads more messages. CPU per message went up by only about 6% at 10 ms. Most of the gain is already there at 100 ms, so that is a safe place to start.

A bigger queue also works, because there is more to read while the timer runs. It costs memory, and the timer is still there.

## When it makes no difference

With 1 KB and 10 KB messages, the same change did almost nothing: 1,271k to 1,280k, and 331k to 334k. My guess is that the queue rarely filled.

Large messages can still stall if you raise the fetch size. With 10 KB messages, the default timer and `max.partition.fetch.bytes` at 8 MB, throughput fell from 331k to 157k. Bigger fetches probably reach the 64 MB limit sooner. If you change the fetch size, check for the log line again.

## Set it in your client

Rust, with `rdkafka`:

```rust
let consumer: BaseConsumer = ClientConfig::new()
    .set("bootstrap.servers", "localhost:9092")
    .set("group.id", "my-group")
    .set("fetch.queue.backoff.ms", "10")
    .create()?;
```

Python, with `confluent-kafka`:

```python
consumer = Consumer({
    "bootstrap.servers": "localhost:9092",
    "group.id": "my-group",
    "fetch.queue.backoff.ms": 10,
})
```

After this change my consumer had a new limit: `poll()` returns one message per call, and the thread that called it was at 100%. The fix for that is in the [full Java and Rust benchmark](/blog/java-vs-rust-kafka-client-performance#gap-2-the-consumer-that-took-naps). The full tables are in the [benchmark repository](https://github.com/yashLadha/java-vs-rust-kafka-client-benchmark/blob/main/docs/diagnosis.md).
