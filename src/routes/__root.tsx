import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Navbar } from "@/components/site/Navbar";
import { Footer, WhatsAppFab } from "@/components/site/Footer";
import { ScrollToTop } from "@/components/site/ScrollToTop";
import { SiteLanguageProvider } from "@/components/site/SiteLanguageProvider";
import { useSiteLanguage } from "@/lib/site-language";

function NotFoundComponent() {
  return (
    <SiteLanguageProvider>
      <NotFoundContent />
    </SiteLanguageProvider>
  );
}

function NotFoundContent() {
  const { t } = useSiteLanguage();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="font-display text-8xl font-bold">404</h1>
        <h2 className="mt-4 text-xl font-semibold">{t("Page not found")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("This route doesn't exist. Let's get you back on the road.")}
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center bg-primary px-5 py-3 text-xs font-semibold uppercase tracking-[0.2em] text-primary-foreground"
          >
            {t("Go home")}
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <SiteLanguageProvider>
      <ErrorContent router={router} reset={reset} />
    </SiteLanguageProvider>
  );
}

function ErrorContent({
  router,
  reset,
}: {
  router: ReturnType<typeof useRouter>;
  reset: () => void;
}) {
  const { t } = useSiteLanguage();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight">{t("This page didn't load")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("Something went wrong on our end. You can try refreshing or head back home.")}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            {t("Try again")}
          </button>
          <a href="/" className="border border-input px-4 py-2 text-sm font-medium">
            {t("Go home")}
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "DC Cabs — Pan-India & International Corporate Mobility" },
      {
        name: "description",
        content:
          "Premium corporate mobility, chauffeur-driven transportation and customized travel across India and key international destinations.",
      },
      { name: "author", content: "DC Cabs" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "theme-color", content: "#07070A" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "preconnect", href: "https://photon.komoot.io", crossOrigin: "anonymous" },
      { rel: "preconnect", href: "https://router.project-osrm.org", crossOrigin: "anonymous" },
      { rel: "preconnect", href: "https://tiles.openfreemap.org", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Archivo:wght@500;700;800&family=Manrope:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");

  return (
    <QueryClientProvider client={queryClient}>
      <SiteLanguageProvider pathname={pathname}>
        <ScrollToTop pathname={pathname} />
        {!isAdminRoute && <Navbar />}
        <main>
          <Outlet />
        </main>
        {!isAdminRoute && <Footer />}
        {!isAdminRoute && <WhatsAppFab />}
      </SiteLanguageProvider>
    </QueryClientProvider>
  );
}
