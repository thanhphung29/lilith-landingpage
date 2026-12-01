import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import FeedbackForm from "@/components/FeedbackForm";
import Footer from "@/components/Footer";
import { routing } from "@/i18n/routing";

// The survey is for people who took part: keep it out of search results
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({
    locale: hasLocale(routing.locales, locale) ? locale : routing.defaultLocale,
    namespace: "Feedback",
  });
  return { title: t("meta_title"), robots: { index: false, follow: false } };
}

export default function FeedbackPage() {
  return (
    <>
      <main className="relative z-20 flex-1 px-4 pt-28 pb-20 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <FeedbackForm />
        </div>
      </main>
      <Footer />
    </>
  );
}
