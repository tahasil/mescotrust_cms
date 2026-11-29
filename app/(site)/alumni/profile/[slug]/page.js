import { cache } from "react";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import AlumniProfileView from "@/components/alumni/AlumniProfileView";
import { getProfileForViewer } from "@/lib/alumni/alumniQueries";
import { getAlumniViewer, loadAlumniSettings } from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

/**
 * One alumni member (UAT3 T3-14). Never indexed by search engines: members
 * join a network, not a public listing on Google.
 */
const load = cache(async (slug) => {
  try {
    const [settings, { viewer }] = await Promise.all([loadAlumniSettings(), getAlumniViewer(cookies())]);
    const result = await getProfileForViewer(slug, settings, viewer);
    return { ...result, settings, viewer };
  } catch (err) {
    console.error("[alumni] profile page failed:", err?.message || err);
    return { status: "unavailable" };
  }
});

export async function generateMetadata({ params }) {
  const result = await load(params.slug);
  const robots = { index: false, follow: false };
  if (result.status !== "ok") return { title: "Alumni profile", robots };
  return { title: `${result.profile.fullName} | Alumni`, robots };
}

export default async function AlumniProfilePage({ params }) {
  const result = await load(params.slug);
  if (result.status === "not_found") notFound();
  return (
    <main>
      <AlumniProfileView
        status={result.status}
        profile={result.profile || null}
        posts={result.posts || []}
        own={Boolean(result.own)}
        signedIn={Boolean(result.viewer?.signedIn)}
        portalPath={result.settings?.portalPath || "/alumni"}
      />
    </main>
  );
}
