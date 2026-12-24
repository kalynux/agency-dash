import { useRef, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

interface ChoiceChipsProps<T extends string> {
  value: T | null | undefined;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
  /** Accessible name for the group — usually the field's label text. */
  label: string;
  id?: string;
  className?: string;
}

/**
 * Past this many answers the row stops being a form question and becomes a
 * filter strip (a status filter with four or five states). Shared equally and
 * wrapping, five chips on a phone came out as four and an orphan stretched
 * across a row of its own — so on a phone they scroll sideways instead, one
 * line, each chip its natural width.
 */
const SCROLL_AT = 4;

/**
 * A single choice shown as a row of buttons, for questions with two or three
 * short answers. Replaces a Select there: every answer is visible at once and
 * picking one is a single tap instead of open → scroll → tap.
 *
 * With two or three answers the buttons share the row equally and wrap onto a
 * second line rather than squeezing a label, so a long translation never gets
 * cut off. With four or more (see `SCROLL_AT`) the row scrolls on a phone.
 *
 * Keyboard: one tab stop for the group, arrow keys move the choice — the
 * standard radio-group pattern.
 */
export function ChoiceChips<T extends string>({
  value,
  onChange,
  options,
  label,
  id,
  className,
}: ChoiceChipsProps<T>) {
  const groupRef = useRef<HTMLDivElement>(null);
  const scrolls = options.length >= SCROLL_AT;
  const selectedIndex = options.findIndex((o) => o.value === value);
  // The one tab stop: the chosen chip, or the first when nothing is chosen.
  const tabStop = selectedIndex === -1 ? 0 : selectedIndex;

  const choose = (index: number) => {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    const button = groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[index];
    button?.focus();
    // Bring a chip that was half off the edge of a scrolling strip into view.
    button?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const current = selectedIndex === -1 ? 0 : selectedIndex;
    const last = options.length - 1;
    let next: number | null = null;
    switch (event.key) {
      case 'ArrowRight':
        next = rtl ? current - 1 : current + 1;
        break;
      case 'ArrowLeft':
        next = rtl ? current + 1 : current - 1;
        break;
      case 'ArrowDown':
        next = current + 1;
        break;
      case 'ArrowUp':
        next = current - 1;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    choose(next < 0 ? last : next > last ? 0 : next);
  };

  return (
    <div
      ref={groupRef}
      id={id}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn(
        'flex flex-wrap gap-2',
        scrolls &&
          // One line on a phone. A scroll container clips on both axes, so the
          // 4px inset (cancelled by the negative margin) is what keeps the 3px
          // focus ring visible. Scrollbar hidden — the half-visible chip at the
          // edge is the cue that there is more.
          'max-md:-m-1 max-md:flex-nowrap max-md:overflow-x-auto max-md:overscroll-x-contain max-md:p-1 max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden',
        className,
      )}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={index === tabStop ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              'h-11 grow basis-0 whitespace-nowrap rounded-lg border px-3 text-sm transition-colors md:h-10',
              scrolls && 'max-md:shrink-0 max-md:grow-0 max-md:basis-auto max-md:rounded-full max-md:px-4',
              'outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
              selected
                ? 'border-primary bg-primary/10 font-medium text-foreground'
                : 'border-input text-muted-foreground hover:bg-accent hover:text-foreground dark:bg-input/30',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
