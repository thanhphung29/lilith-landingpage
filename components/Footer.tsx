import Image from "next/image";
import { COMPANY_LOGOS, SOCIALS } from "./socials";

export default function Footer({ showSocial = false }: { showSocial?: boolean }) {
  return (
    <footer className="relative z-10 border-t border-gothic-gold/60 bg-gothic-deep px-4 py-3 text-center text-xs text-gothic-lavender/60">
      {showSocial && (
        <div className="flex items-center justify-center gap-6 py-3 text-xl text-gothic-gold">
          {SOCIALS.map(({ label, href, icon }) => (
            <a
              key={label}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={label}
              className="transition-colors hover:text-gothic-ivory"
            >
              <i className={`fa-brands ${icon}`} aria-hidden="true" />
            </a>
          ))}
        </div>
      )}
      {/* Company logos: same height on both, centred, with the copyright line below */}
      <div className="flex items-center justify-center gap-6 pt-2 pb-3.5 sm:gap-8">
        {COMPANY_LOGOS.map(({ label, href, src, width, height }) => (
          <a
            key={label}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center opacity-80 transition-opacity hover:opacity-100"
          >
            <Image
              src={src}
              alt={label}
              width={width}
              height={height}
              // Static PNGs, served as is (same as the game logo)
              unoptimized
              className="h-5 w-auto max-w-none sm:h-6"
            />
          </a>
        ))}
      </div>
      <p className="tracking-wider text-gothic-ivory/80">
        <span className="inline-block">©2026 Fahrenheit 213 Inc.</span>{" "}
        <span className="inline-block">All rights reserved. / LUNAR PULSE PROJECT</span>
      </p>
    </footer>
  );
}
