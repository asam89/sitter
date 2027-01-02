import type { Metadata } from "next";
import { PageTitle } from "@/components/ui";
import { CheckInForm } from "./CheckInForm";

// Reached from a QR code at the table, so it stays out of search.
export const metadata: Metadata = {
  title: "Kids check-in",
  robots: { index: false, follow: false },
};

export default function CheckInPage() {
  return (
    <div className="mx-auto max-w-lg">
      <PageTitle
        title="Kids check-in"
        subtitle="Takes about a minute. One form per family, then each child gets a QR pass."
      />
      <CheckInForm />
    </div>
  );
}
