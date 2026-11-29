"use client";

import Link from "next/link";
import InnerPageHero from "@/components/site/InnerPageHero/InnerPageHero";
import { PageContainer } from "@/styles/Theme";
import { AlumniStyles, Avatar, BackLink, Facts, MembersOnlyNotice, Notice, Paragraphs, PostList } from "./AlumniUi";
import { ACCOUNT_PATH, placeLine, roleLine } from "./alumniClient";

const plain = (value) => String(value || "").replace(/\*/g, "");

/** Body of /alumni/profile/<slug> (UAT3 T3-14). */
export default function AlumniProfileView({ status, profile, posts = [], own, signedIn, portalPath }) {
  const crumbs = [
    { label: "Home", href: "/" },
    { label: "Alumni", href: portalPath },
  ];

  if (status !== "ok" || !profile) {
    return (
      <AlumniStyles>
        <InnerPageHero title="Alumni *profile*" description="Members of the MESCO alumni network." breadcrumbItems={[...crumbs, { label: "Profile", href: "" }]} />
        <PageContainer>
          <div className="fable-section" style={{ display: "grid", gap: 24, maxWidth: 760 }}>
            {status === "restricted" ? <MembersOnlyNotice signedIn={signedIn} what="alumni profiles" /> : null}
            {status === "unavailable" ? (
              <Notice tone="bad" title="Something went wrong">
                The alumni network is temporarily unavailable. Please try again later.
              </Notice>
            ) : null}
            <BackLink href={portalPath}>All alumni</BackLink>
          </div>
        </PageContainer>
      </AlumniStyles>
    );
  }

  const name = plain(profile.fullName);
  const firstName = name.split(" ").find((part) => !/^(dr|mr|mrs|ms|adv|prof)\.?$/i.test(part)) || name;

  return (
    <AlumniStyles>
      <InnerPageHero
        title={name}
        description={roleLine(profile) || "Member of the MESCO alumni network"}
        breadcrumbItems={[...crumbs, { label: name, href: "" }]}
        pageTitle={name}
        // A person's name, not a tagline: no last-word highlight.
        titleHighlightColorKey="White"
      />
      <PageContainer>
        <div className="fable-section al-page">
          <div className="al-page__main">
            {own ? (
              <div className="al-bar">
                <span>This is how other people see your profile.</span>
                <Link href={ACCOUNT_PATH} className="fable-text-link" prefetch={false}>
                  Edit my profile
                </Link>
              </div>
            ) : null}

            <section style={{ display: "grid", gap: 14 }}>
              <h2 className="al-h2">About {firstName}</h2>
              {profile.bio ? (
                <Paragraphs text={profile.bio} />
              ) : (
                <p className="al-hint" style={{ fontSize: 15 }}>{firstName} hasn&apos;t written about themselves yet.</p>
              )}
            </section>

            {posts.length ? (
              <section style={{ display: "grid", gap: 16 }}>
                <h2 className="al-h2">Posts by {firstName}</h2>
                <PostList posts={posts} hideAuthor columns={2} />
              </section>
            ) : null}

            <BackLink href={portalPath}>All alumni</BackLink>
          </div>

          <aside className="al-page__aside">
            <div className="fable-card al-side">
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 18 }}>
                <Avatar name={name} photoUrl={profile.photoUrl} size={120} />
              </div>
              <p className="al-kicker">Details</p>
              <Facts
                items={[
                  ["School or programme", profile.institution],
                  ["Batch", profile.batchYear ? `Batch of ${profile.batchYear}` : ""],
                  ["Course", profile.course],
                  ["Lives in", placeLine(profile)],
                  ["Field of work", profile.profession],
                ]}
              />
              {profile.linkedinUrl ? (
                <a href={profile.linkedinUrl} target="_blank" rel="noopener noreferrer nofollow" className="fable-button al-button-ghost">
                  LinkedIn profile
                </a>
              ) : null}
              {profile.email ? (
                <a href={`mailto:${profile.email}`} className="fable-button">
                  Email {firstName}
                </a>
              ) : null}
            </div>
          </aside>
        </div>
      </PageContainer>
    </AlumniStyles>
  );
}
