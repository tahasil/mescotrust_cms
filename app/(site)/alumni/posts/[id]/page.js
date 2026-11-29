import { cache } from "react";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import AlumniPostView from "@/components/alumni/AlumniPostView";
import { getPostForViewer } from "@/lib/alumni/alumniQueries";
import { POST_TYPE_LABELS, isIndexablePostType } from "@/lib/alumni/alumniRules";
import { getAlumniViewer, loadAlumniSettings } from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

/** One alumni board post with its replies (UAT3 T3-14). Only stories are indexed. */
const load = cache(async (id) => {
  try {
    const [settings, { viewer }] = await Promise.all([loadAlumniSettings(), getAlumniViewer(cookies())]);
    const result = await getPostForViewer(id, settings, viewer);
    return { ...result, settings, viewer };
  } catch (err) {
    console.error("[alumni] post page failed:", err?.message || err);
    return { status: "unavailable" };
  }
});

export async function generateMetadata({ params }) {
  const result = await load(params.id);
  if (result.status !== "ok") return { title: "Alumni post", robots: { index: false, follow: false } };
  const { post, postStatus } = result;
  const indexable = postStatus === "published" && isIndexablePostType(post.type);
  const description = post.excerpt || `${POST_TYPE_LABELS[post.type]} from the alumni network`;
  return {
    title: `${post.title} | Alumni`,
    description,
    alternates: { canonical: `/alumni/posts/${post.id}` },
    robots: indexable ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: {
      title: post.title,
      description,
      type: "article",
      url: `/alumni/posts/${post.id}`,
      ...(post.imageUrl ? { images: [{ url: post.imageUrl }] } : {}),
    },
  };
}

export default async function AlumniPostPage({ params }) {
  const result = await load(params.id);
  if (result.status === "not_found") notFound();
  return (
    <main>
      <AlumniPostView
        status={result.status}
        type={result.type || result.post?.type || ""}
        post={result.post || null}
        initialReplies={result.replies || []}
        canReply={Boolean(result.canReply)}
        own={Boolean(result.own)}
        postStatus={result.postStatus || ""}
        signedIn={Boolean(result.viewer?.signedIn)}
        member={Boolean(result.viewer?.member)}
        repliesNeedApproval={Boolean(result.settings?.repliesNeedApproval)}
        portalPath={result.settings?.portalPath || "/alumni"}
      />
    </main>
  );
}
