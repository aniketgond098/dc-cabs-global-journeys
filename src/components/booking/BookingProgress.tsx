import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { BookingButton } from "./BookingButton";
import { useSiteLanguage } from "@/lib/site-language";

export function BookingProgress({
  step,
  onStep,
  canNavigateToStep,
}: {
  step: number;
  onStep: (step: number) => void;
  canNavigateToStep?: (step: number) => boolean;
}) {
  const { t } = useSiteLanguage();
  const bookingSteps = [
    "Ride selection",
    "Journey details",
    "Fare",
    "Guest details",
    "Review",
    "Payment",
  ];

  return (
    <nav aria-label={t("Booking progress")} className="booking-progress mb-10">
      <ol className="booking-progress__list grid grid-cols-3 gap-x-4 gap-y-5 md:grid-cols-6">
        {bookingSteps.map((label, index) => (
          <li
            key={label}
            className={`booking-progress__item ${index === step ? "is-current" : ""} ${index < step ? "is-complete" : ""}`}
          >
            <BookingButton
              type="button"
              variant="ghost"
              disabled={canNavigateToStep ? !canNavigateToStep(index) : index > step}
              aria-current={index === step ? "step" : undefined}
              onClick={() => onStep(index)}
              className={cn(
                "w-full justify-start gap-2 rounded-none p-0 text-left hover:bg-transparent hover:text-primary-tint",
                "booking-progress__button",
                index === step ? "text-foreground" : "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "booking-progress__number grid size-7 shrink-0 place-items-center border text-[10px]",
                  index === step && "border-primary bg-primary text-primary-foreground",
                  index < step && "border-primary text-primary-tint",
                )}
              >
                {index < step ? <Check className="size-3" /> : `0${index + 1}`}
              </span>
              <span className="booking-progress__label whitespace-normal text-[11px] leading-tight">
                {t(label)}
              </span>
              <span className="booking-progress__track" aria-hidden="true">
                <span className="booking-progress__fill" />
              </span>
            </BookingButton>
          </li>
        ))}
      </ol>
    </nav>
  );
}
