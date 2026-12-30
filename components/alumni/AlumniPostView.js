"use client";

import { useState } from "react";
import Link from "next/link";
import InnerPageHero from "@/components/site/InnerPageHero/InnerPageHero";
import { PageContainer } from "@/styles/Theme";
import { LIMITS, POST_STATUS_LABELS } from "@/lib/alumni/alumniRules";
import {
  AlumniStyles,
  Avatar,
  BackLink,
  Facts,
  MembersOnlyNotice,
  Notice,
  Paragraphs,
  ShareButtons,
} from "./AlumniUi";
import { ACCOUNT_PATH, alumniFetch, formatDay, formatDayTime, profileHref } from "./alumniClient";

const RESTRICTED_WHAT = { job: "job posts", community: "community posts", meetup: "meetups" };
const KIND_PLURAL = { job: "Jobs", story: "Stories", community: "Community", meetup: "Meetups" };

/** Member text in a hero title must not turn *words* into highlights. */
const plain = (value) => String(value || "").replace(/\*/g, "");

function heroLine(post) {
  const by = post.authorName || "an alumni member";
  if (post.type === "job") return [post.job?.organisation, post.job?.location].filter(Boolean).join(" · ") || `Shared by ${by}`;
  if (post.type === "meetup") return `${formatDayTime(post.meetup?.startsAt)}${post.meetup?.isOnline ? " · Online" : post.meetup?.city ? ` · ${post.meetup.city}` : ""}`;
  if (post.type === "story") return `A story by ${by}${post.authorBatch ? `, batch of ${post.authorBatch}` : ""}`;
  return `Posted by ${by} on ${formatDay(post.publishedAt)}`;
}

function JobSide({ job }) {
  return (
    <div className="fable-card al-side">
      <p className="al-kicker">Job details</p>
      <Facts
        items={[
          ["Organisation", job.organisation],
          ["Location", job.location],
          ["Type", job.workTypeLabel],
          ["Apply by", job.closesAt ? formatDay(job.closesAt) : ""],
        ]}
      />
      {job.closed ? (
        <p className="al-hint" style={{ marginTop: 16, fontWeight: 600 }}>This opening has closed.</p>
      ) : (
        <>
          {job.applyUrl ? (
            <a href={job.applyUrl} target="_blank" rel="noopener noreferrer nofollow" className="fable-button">
              Apply now
            </a>
          ) : null}
          {job.applyEmail ? (
            <a href={`mailto:${job.applyEmail}`} className={`fable-button${job.applyUrl ? " al-button-ghost" : ""}`}>
              {job.applyUrl ? "Apply by email" : "Apply now"}
            </a>
          ) : null}
          {job.applyEmail ? <p className="al-hint" style={{ marginTop: 10, textAlign: "center" }}>{job.applyEmail}</p> : null}
        </>
      )}
    </div>
  );
}

function MeetupSide({ meetup }) {
  return (
    <div className="fable-card al-side">
      <p className="al-kicker">Meetup details</p>
      <Facts
        items={[
          ["Date", formatDay(meetup.startsAt)],
          ["Time", formatDayTime(meetup.startsAt).split(", ").slice(-1)[0]],
          ["Mode", meetup.isOnline ? "Online" : "In person"],
          ["Venue", [meetup.venue, meetup.city].filter(Boolean).join(", ")],
        ]}
      />
      {meetup.joinUrl ? (
        <a href={meetup.joinUrl} target="_blank" rel="noopener noreferrer nofollow" className="fable-button">
          {meetup.isOnline ? "Join online" : "Sign up"}
        </a>
      ) : null}
    </div>
  );
}

function AuthorSide({ post }) {
  return (
    <div className="fable-card al-side">
      <p className="al-kicker">Posted by</p>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <Avatar name={post.authorName} photoUrl={post.authorPhotoUrl} size={52} />
        <div style={{ display: "grid", gap: 2, minWidth: 0 }}>
          <strong style={{ fontSize: 16 }}>{post.authorName}</strong>
          {post.authorBatch ? <span className="al-muted" style={{ fontSize: 13.5 }}>Batch of {post.authorBatch}</span> : null}
        </div>
      </div>
      {post.authorSlug ? (
        <Link href={profileHref(post.authorSlug)} className="fable-button al-button-ghost" prefetch={false}>
          View profile
        </Link>
      ) : null}
    </div>
  );
}

function Reply({ reply }) {
  return (
    <li className="fable-card" style={{ padding: "16px 20px", display: "grid", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <Avatar name={reply.authorName} photoUrl={reply.authorPhotoUrl} size={36} />
        <div style={{ display: "grid", gap: 1 }}>
          {reply.authorSlug ? (
            <Link href={profileHref(reply.authorSlug)} prefetch={false} style={{ fontWeight: 600 }}>
              {reply.authorName}
            </Link>
          ) : (
            <strong>{reply.authorName}</strong>
          )}
          <span className="al-muted" style={{ fontSize: 13 }}>{formatDayTime(reply.createdAt)}</span>
        </div>
        {reply.pending ? <span className="al-chip is-warn" style={{ marginLeft: "auto" }}>Waiting for approval</span> : null}
      </div>
      <Paragraphs text={reply.body} />
    </li>
  );
}

function ReplyForm({ postId, repliesNeedApproval, onReplied }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    if (body.trim().length < 2) {
      setError("Write your reply first.");
      return;
    }
    setBusy(true);
    setError("");
    setNote("");
    const res = await alumniFetch(`posts/${postId}/replies`, { method: "POST", body: { body } });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setBody("");
    setNote(res.data.message || "");
    onReplied(res.data.reply);
  };

  return (
    <form onSubmit={submit} noValidate className="fable-card" style={{ padding: "clamp(18px,2vw,24px)", display: "grid", gap: 12 }}>
      <div className="fable-field" data-invalid={error ? "true" : undefined}>
        <label htmlFor="al-reply">Write a reply</label>
        <textarea
          id="al-reply"
          rows={3}
          value={body}
          maxLength={LIMITS.replyBody}
          onChange={(event) => setBody(event.target.value)}
          disabled={busy}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={error ? "al-reply-error" : undefined}
          style={{ minHeight: 96 }}
        />
        {error ? <p id="al-reply-error" className="al-error" role="alert">{error}</p> : null}
        {note ? <p className="al-hint" role="status">{note}</p> : null}
      </div>
      <div className="al-actions">
        <button type="submit" className="fable-button" disabled={busy}>
          {busy ? "Sending…" : "Post reply"}
        </button>
        {repliesNeedApproval ? <span className="al-hint">Replies appear once MESCO has checked them.</span> : null}
      </div>
    </form>
  );
}

/** Body of /alumni/posts/<id> (UAT3 T3-14). */
export default function AlumniPostView({
  status,
  type,
  post,
  initialReplies = [],
  canReply,
  own,
  postStatus,
  signedIn,
  member,
  repliesNeedApproval,
  portalPath,
}) {
  const [replies, setReplies] = useState(initialReplies);
  const kind = post?.type || type;
  const crumbs = [
    { label: "Home", href: "/" },
    { label: "Alumni", href: portalPath },
    { label: KIND_PLURAL[kind] || "Post", href: "" },
  ];

  if (status !== "ok" || !post) {
    return (
      <AlumniStyles>
        <InnerPageHero title="Alumni *network*" description="Jobs, stories and meetups shared by MESCO alumni." breadcrumbItems={crumbs} />
        <PageContainer>
          <div className="fable-section" style={{ display: "grid", gap: 24, maxWidth: 760 }}>
            {status === "restricted" ? <MembersOnlyNotice signedIn={signedIn} what={RESTRICTED_WHAT[type] || "this post"} /> : null}
            {status === "unavailable" ? (
              <Notice tone="bad" title="Something went wrong">
                The alumni network is temporarily unavailable. Please try again later.
              </Notice>
            ) : null}
            <BackLink href={portalPath}>All alumni posts</BackLink>
          </div>
        </PageContainer>
      </AlumniStyles>
    );
  }

  return (
    <AlumniStyles>
      <InnerPageHero
        title={plain(post.title)}
        description={heroLine(post)}
        breadcrumbItems={[...crumbs, { label: plain(post.title), href: "" }]}
        pageTitle={plain(post.title)}
        // Member-written titles: no automatic last-word highlight.
        titleHighlightColorKey="White"
      />
      <PageContainer>
        <div className="fable-section al-page">
          <article className="al-page__main">
            {own && postStatus !== "published" ? (
              <Notice tone={postStatus === "rejected" ? "bad" : "quiet"} title={POST_STATUS_LABELS[postStatus] || postStatus}>
                {postStatus === "pending"
                  ? "Only you can see this post until MESCO approves it."
                  : postStatus === "rejected"
                    ? "MESCO didn't publish this post. Only you can see it."
                    : "This post is hidden. Only you can see it."}
              </Notice>
            ) : null}

            {post.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={post.imageUrl} alt="" style={{ width: "100%", borderRadius: 20, display: "block" }} />
            ) : null}

            <Paragraphs text={post.body} />

            {postStatus === "published" ? <ShareButtons title={post.title} /> : null}

            <section aria-labelledby="al-replies" style={{ display: "grid", gap: 14, paddingTop: 28, borderTop: "1px solid var(--fable-border)" }}>
              <h2 id="al-replies" className="al-h2">
                {replies.length ? `${replies.length} ${replies.length === 1 ? "reply" : "replies"}` : "Replies"}
              </h2>
              {replies.length ? (
                <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 }}>
                  {replies.map((reply) => (
                    <Reply key={reply.id} reply={reply} />
                  ))}
                </ul>
              ) : (
                <p className="al-hint" style={{ fontSize: 15 }}>No replies yet.{canReply ? " Be the first to reply." : ""}</p>
              )}
              {canReply ? (
                <ReplyForm
                  postId={post.id}
                  repliesNeedApproval={repliesNeedApproval}
                  onReplied={(reply) => setReplies((current) => [...current, reply])}
                />
              ) : postStatus === "published" && !member ? (
                <div className="al-bar">
                  <span>{signedIn ? "Only approved alumni can reply." : "Alumni can reply to this post."}</span>
                  <Link href={ACCOUNT_PATH} className="fable-text-link" prefetch={false}>
                    {signedIn ? "My alumni account" : "Sign in to reply"}
                  </Link>
                </div>
              ) : null}
            </section>

            <BackLink href={portalPath}>All alumni posts</BackLink>
          </article>

          <aside className="al-page__aside">
            {post.type === "job" && post.job ? <JobSide job={post.job} /> : null}
            {post.type === "meetup" && post.meetup ? <MeetupSide meetup={post.meetup} /> : null}
            <AuthorSide post={post} />
          </aside>
        </div>
      </PageContainer>
    </AlumniStyles>
  );
}

