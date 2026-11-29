import { Suspense } from "react";
import AlumniAccountClient from "@/components/alumni/AlumniAccountClient";

export const dynamic = "force-dynamic";

export const metadata = {
  // The root layout's title template appends the site name.
  title: "Alumni account",
  description: "Sign in to the alumni network with your email, join, and manage your alumni profile and posts.",
  robots: { index: false, follow: false },
};

export default function AlumniAccountPage() {
  return (
    <main>
      <Suspense fallback={null}>
        <AlumniAccountClient />
      </Suspense>
    </main>
  );
}
