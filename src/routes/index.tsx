import { createFileRoute, Link } from "@tanstack/react-router";
import hero from "@/assets/hero.jpg";
import { JourneyTrace } from "@/components/site/JourneyTrace";
import { Reveal } from "@/components/site/Reveal";
import { ClosingCTA, CTALink, SectionHeading } from "@/components/site/ui";
import {
  Differentiators,
  FleetPreview,
  IndiaNetwork,
  ServiceList,
  StatsSection,
  WorldNetwork,
} from "@/components/site/sections";
import { extendedNetwork, keyHubs, tours } from "@/content/site";
import { useSiteLanguage } from "@/lib/site-language";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "DC Cabs — From India. To the World." },
      {
        name: "description",
        content:
          "Premium corporate mobility, chauffeur-driven transportation and customized travel across 45+ Indian cities and key international destinations.",
      },
      { property: "og:title", content: "DC Cabs — From India. To the World." },
      {
        property: "og:description",
        content:
          "Pan-India & international corporate mobility, chauffeur-driven travel and bespoke journeys.",
      },
    ],
  }),
  component: Home,
});

function Home() {
  const { language, copy, t } = useSiteLanguage();

  return (
    <>
      {/* HERO */}
      <section
        dir={language === "ar" ? "rtl" : "ltr"}
        className="relative flex min-h-svh items-end overflow-hidden"
      >
        <img
          src={hero}
          alt={t("Black executive sedan on Mumbai's Marine Drive at dusk")}
          width={1920}
          height={1088}
          className="animate-slow-zoom absolute inset-0 size-full object-cover object-[70%_center]"
        />
        <div className="bg-scrim absolute inset-0" />
        <div className="bg-scrim-side absolute inset-0" />
        <div className="container-x relative pb-16 pt-40 md:pb-24">
          <Reveal>
            <p className="eyebrow mb-8 flex items-center gap-3 text-foreground/80">
              <span className="h-px w-8 bg-primary" /> {copy.eyebrow}
            </p>
            <h1 className="font-display text-[clamp(2.2rem,10vw,10rem)] font-extrabold uppercase">
              {copy.from}
              <br />
              <span className="text-foreground/40">{copy.to}</span>
            </h1>
          </Reveal>
          <Reveal delay={200} className="mt-10 grid gap-8 md:grid-cols-[1fr_auto] md:items-end">
            <p className="max-w-lg text-lg leading-relaxed text-foreground/80">
              {copy.description}
            </p>
            <div className="flex flex-wrap gap-4">
              <CTALink to="/book">{copy.plan}</CTALink>
              <CTALink to="/fleet" variant="outline">
                {copy.fleet}
              </CTALink>
            </div>
          </Reveal>
        </div>
      </section>

      <StatsSection />

      {/* INTRO */}
      <section className="py-24 md:py-40">
        <div className="container-x grid items-center gap-14 lg:grid-cols-2 lg:gap-24">
          <div>
            <SectionHeading
              eyebrow="Who we are"
              title={
                <>
                  {t("One mobility partner.")} <span className="text-foreground/40">{t("Across India.")}</span>
                </>
              }
              intro={t("DC Cabs delivers reliable ground transportation and customized tour solutions across 45+ major Indian cities — and coordinates seamless mobility in key international destinations. Executive airport transfers, chauffeur-driven fleets and complete itineraries, managed by one trusted in-destination partner.")}
            />
            <Reveal delay={150} className="mt-10">
              <CTALink to="/about" variant="ghost">
                {t("About DC Cabs")}
              </CTALink>
            </Reveal>
          </div>
          <Reveal delay={100} className="aspect-[4/5]">
            <JourneyTrace />
          </Reveal>
        </div>
      </section>

      {/* SERVICES */}
      <section className="border-t border-border bg-charcoal py-24 md:py-36">
        <div className="container-x">
          <SectionHeading
              eyebrow="Services"
            title={
              <>
                {t("Every movement,")} <br />
                {t("considered.")}
              </>
            }
            className="mb-16"
          />
          <ServiceList />
        </div>
      </section>

      {/* FLEET */}
      <section className="py-24 md:py-36">
        <div className="container-x">
          <div className="mb-16 flex flex-col justify-between gap-8 md:flex-row md:items-end">
            <SectionHeading
              eyebrow="The fleet"
              title={
                <>
                  {t("Chosen for")} <br />
                  {t("the journey.")}
                </>
              }
            />
            <Reveal className="max-w-sm text-muted-foreground">
              {t("From executive sedans to luxury coaches — a fleet matched to every guest, group and occasion.")}
            </Reveal>
          </div>
          <FleetPreview />
        </div>
      </section>

      {/* INDIA NETWORK */}
      <section className="border-t border-border bg-charcoal py-24 md:py-36">
        <div className="container-x grid items-center gap-16 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <SectionHeading
              eyebrow="Pan-India presence"
              title={
                <>
                  {t("45+ cities.")} <span className="text-foreground/40">{t("One connected network.")}</span>
                </>
              }
            />
            <Reveal delay={150} className="mt-12">
              <p className="eyebrow mb-4 text-primary-tint">{t("Key service hubs")}</p>
              <p className="text-xl leading-relaxed text-foreground">{keyHubs.join(" · ")}</p>
              <p className="eyebrow mb-4 mt-10">{t("Extended network")}</p>
              <p className="leading-relaxed text-muted-foreground">
                {extendedNetwork.join(" · ")} · {t("+20 more locations")}
              </p>
            </Reveal>
          </div>
          <Reveal delay={100}>
            <IndiaNetwork />
          </Reveal>
        </div>
      </section>

      {/* WORLD */}
      <section className="py-24 md:py-36">
        <div className="container-x">
          <SectionHeading
            eyebrow="Global reach"
            title={
              <>
                {t("India to")} <span className="text-primary">{t("the world.")}</span>
              </>
            }
            intro={t("With a strong Pan-India presence and an expanding international mobility network, DC Cabs connects travelers, corporate teams and global travel partners with reliable ground transportation across key destinations.")}
          />
          <Reveal delay={100} className="mt-16 overflow-x-auto">
            <div className="min-w-[720px]">
              <WorldNetwork />
            </div>
          </Reveal>
          <Reveal className="mt-12">
            <CTALink to="/destinations" variant="outline">
              {t("Explore destinations")}
            </CTALink>
          </Reveal>
        </div>
      </section>

      {/* WHY */}
      <section className="border-t border-border bg-charcoal py-24 md:py-36">
        <div className="container-x">
          <SectionHeading
            eyebrow="Why DC Cabs"
            title={
              <>
                {t("Why partners")} <br />
                {t("choose us.")}
              </>
            }
            className="mb-16"
          />
          <Differentiators />
        </div>
      </section>

      {/* TOURS */}
      <section className="py-24 md:py-36">
        <div className="container-x">
          <div className="mb-16 flex flex-col justify-between gap-8 md:flex-row md:items-end">
            <SectionHeading
              eyebrow="India tours"
              title={
                <>
                  {t("India,")} <br />
                  {t("your way.")}
                </>
              }
            />
            <Reveal>
              <CTALink to="/india-tours">Design your journey</CTALink>
            </Reveal>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {tours.slice(0, 3).map((tour, i) => (
              <Reveal key={tour.title} delay={i * 100} className="group">
                <Link to="/india-tours" className="block">
                  <div className="aspect-[3/4] overflow-hidden">
                    <img
                      src={tour.image ?? ""}
                      alt={t(tour.title)}
                      loading="lazy"
                      className="size-full object-cover transition-transform duration-[1400ms] group-hover:scale-105"
                    />
                  </div>
                  <h3 className="font-display mt-6 text-2xl font-bold uppercase">{t(tour.title)}</h3>
                  <p className="mt-2 text-muted-foreground">{t(tour.body)}</p>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <ClosingCTA
        title={
          <>
            {t("One partner.")} <br />
            <span className="text-foreground/40">{t("Multiple destinations.")}</span>
          </>
        }
        body="Whether your clients are traveling across India or exploring international destinations, DC Cabs provides a single point of coordination for ground mobility and customized travel."
      />
    </>
  );
}
