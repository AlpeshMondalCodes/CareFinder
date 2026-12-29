import { useEffect, useRef, useState, type ReactNode } from "react";
import { ExternalLink, LayoutTemplate, Leaf, Moon, ShieldCheck, Sun, X } from "lucide-react";
import { useCare } from "./CareContext";
import { DragSegmented, PinStylePicker } from "./ui";
import { formatSourceNames } from "../lib/display";
import {
  queryableSourceIds,
  sourceDescriptor,
  sourceRegistry,
} from "../lib/sourceRegistry";
import {
  readDesignTheme,
  saveDesignTheme,
  switchDesignTheme,
  type DesignTheme,
} from "../lib/designTheme";

function Dialog({
  titleId,
  onClose,
  className,
  children,
}: {
  titleId: string;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const panel = panelRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusables = () =>
      Array.from(
        panel?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => element.getClientRects().length > 0);

    // Move focus in after remembering the trigger. Using autoFocus on the close
    // button would run during commit, before this effect, and the trigger would
    // be lost — focus would then fall to <body> when the dialog closes.
    (panel?.querySelector<HTMLElement>(".dialog-head .icon-button") ?? focusables()[0])?.focus({
      preventScroll: true,
    });

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !panel?.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.({ preventScroll: true });
    };
  }, []);

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeRef.current();
      }}
      role="presentation"
    >
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className={`dialog${className ? ` ${className}` : ""}`}
        ref={panelRef}
        role="dialog"
      >
        {children}
      </div>
    </div>
  );
}

export function AboutDialog({ onClose }: { onClose: () => void }) {
  const c = useCare();
  const [designTheme, setDesignTheme] = useState<DesignTheme>(() => readDesignTheme());
  const activeSourceNames = queryableSourceIds().map((id) => sourceDescriptor(id).name);
  const approvedSources = Object.values(sourceRegistry).filter(
    (source) => source.status === "approved",
  );

  return (
    <Dialog className="about-dialog" onClose={onClose} titleId="about-title">
      <header className="dialog-head">
        <div>
          <span className="kicker">About this data</span>
          <h2 id="about-title">Know what you’re looking at</h2>
        </div>
        <button
          aria-label="Close about this data"
          className="icon-button"
          onClick={onClose}
          type="button"
        >
          <X aria-hidden="true" size={20} />
        </button>
      </header>
      <div className="dialog-body">
        <section aria-label="Appearance" className="appearance-row">
          <div className="appearance-row__copy">
            <strong>Appearance</strong>
            <span>Warm paper for daylight, deep pine for night.</span>
          </div>
          {c.isDesktop ? (
            <div aria-label="Theme" className="segmented" role="group">
              <button
                aria-pressed={!c.isDark}
                onClick={() => c.setTheme(false)}
                type="button"
              >
                <Sun aria-hidden="true" size={15} />
                Light
              </button>
              <button
                aria-pressed={c.isDark}
                onClick={() => c.setTheme(true)}
                type="button"
              >
                <Moon aria-hidden="true" size={15} />
                Dark
              </button>
            </div>
          ) : (
            <DragSegmented
              ariaLabel="Theme"
              onChange={(value) => c.setTheme(value === "dark")}
              options={[
                {
                  value: "light",
                  label: (
                    <>
                      <Sun aria-hidden="true" size={15} />
                      Light
                    </>
                  ),
                },
                {
                  value: "dark",
                  label: (
                    <>
                      <Moon aria-hidden="true" size={15} />
                      Dark
                    </>
                  ),
                },
              ]}
              value={c.isDark ? "dark" : "light"}
            />
          )}
        </section>

        {c.isDesktop && (
          <section aria-label="Design theme" className="appearance-row">
            <div className="appearance-row__copy">
              <strong>Design theme</strong>
              <span>Simple is the original layout; Redesigned is the new layout.</span>
            </div>
            <div aria-label="Design theme" className="segmented" role="group">
              <button
                aria-pressed={designTheme === "simple"}
                onClick={() => switchDesignTheme("simple")}
                type="button"
              >
                <Leaf aria-hidden="true" size={15} />
                Simple
              </button>
              <button
                aria-pressed={designTheme === "redesigned"}
                onClick={() => {
                  saveDesignTheme("redesigned");
                  setDesignTheme("redesigned");
                }}
                type="button"
              >
                <LayoutTemplate aria-hidden="true" size={15} />
                Redesigned
              </button>
            </div>
          </section>
        )}

        <section aria-label="Map pin style" className="appearance-row appearance-row--pin">
          <div className="appearance-row__copy">
            <strong>Map pin style</strong>
            <span>Pick the new medical cross pin, the Redesigned circle, or the classic pin.</span>
          </div>
          <PinStylePicker />
        </section>

        <section aria-label="About specialties" className="specialty-provenance">
          <strong>About specialties</strong>
          <p>
            Clinical specialties such as cardiology or ophthalmology appear only when a source
            records them — mainly OpenStreetMap tags, whose coverage varies by area. Government
            facility lists here mostly record a facility name and type, not a clinical specialty.
            PMGSY stores facility types (PHC, CHC, Bedded Hospital) in its specialty field, so those
            are labeled as facility types rather than specialties.
          </p>
        </section>

        <section className="trust-card" id="about">
          <span className="trust-card__icon">
            <ShieldCheck aria-hidden="true" size={20} />
          </span>
          <div>
            <strong>Community mapped, not medically verified</strong>
            <p>
              Nearby listings use {formatSourceNames(activeSourceNames)} data. Information may be
              incomplete or out of date, so confirm details with the provider.
            </p>
            <a
              className="text-link"
              href="https://www.openstreetmap.org/copyright"
              rel="noreferrer"
              target="_blank"
            >
              About the data <ExternalLink aria-hidden="true" size={13} />
            </a>
          </div>
        </section>

        <section aria-labelledby="data-sources-title" className="provenance">
          <div className="provenance__head">
            <span className="kicker">Data provenance</span>
            <h3 id="data-sources-title">Data sources, credited individually</h3>
            <p>
              Each listing keeps a link to its source. Similar records are combined only when they
              closely match or share an identifier.
            </p>
          </div>
          <div className="source-cards">
            {approvedSources.map((source) => (
              <article className="source-card" key={source.id}>
                <strong>{source.name}</strong>
                <span>
                  {source.role}
                  {source.id === "dataGovHospitals" ? "" : ` · ${source.license}`}
                </span>
                <a href={source.attributionUrl} rel="noreferrer" target="_blank">
                  <small>
                    {source.creditText} <ExternalLink aria-hidden="true" size={12} />
                  </small>
                </a>
                <span>{source.accessNote}</span>
                <span>{source.restrictions}</span>
                <a href={source.policyUrl} rel="noreferrer" target="_blank">
                  Official use policy <ExternalLink aria-hidden="true" size={11} />
                </a>
              </article>
            ))}
          </div>
        </section>

        <footer className="dialog-foot">
          <span>
            CareFinder <span aria-hidden="true">·</span> An independent community data explorer
          </span>
          <span>Not medical advice or a verified doctor directory.</span>
        </footer>
      </div>
    </Dialog>
  );
}

const shortcuts: Array<{ keys: string[]; label: string }> = [
  { keys: ["/"], label: "Search for a city, area, or pincode" },
  { keys: ["l"], label: "Use my location" },
  { keys: ["↓", "j"], label: "Move to the next nearby place" },
  { keys: ["↑", "k"], label: "Move to the previous nearby place" },
  { keys: ["d"], label: "Directions to the selected place" },
  { keys: ["c"], label: "Call the selected place" },
  { keys: ["Esc"], label: "Close details or leave the search box" },
  { keys: ["?"], label: "Show this shortcut list" },
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog className="shortcuts-dialog" onClose={onClose} titleId="shortcuts-title">
      <header className="dialog-head">
        <div>
          <span className="kicker">Keyboard</span>
          <h2 id="shortcuts-title">Move faster without the mouse</h2>
        </div>
        <button
          aria-label="Close keyboard shortcuts"
          className="icon-button"
          onClick={onClose}
          type="button"
        >
          <X aria-hidden="true" size={20} />
        </button>
      </header>
      <div className="dialog-body">
        <dl className="shortcut-list">
          {shortcuts.map((shortcut) => (
            <div key={shortcut.label}>
              <dt>
                {shortcut.keys.map((key) => (
                  <kbd key={key}>{key}</kbd>
                ))}
              </dt>
              <dd>{shortcut.label}</dd>
            </div>
          ))}
        </dl>
        <p className="shortcut-note">Shortcuts pause while you are typing in the search box.</p>
      </div>
    </Dialog>
  );
}
