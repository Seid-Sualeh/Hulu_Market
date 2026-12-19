"use client";

import { useState } from "react";
import { BRAND, getWebsiteBaseUrl, getWebsiteLogoUrl } from "@/lib/constants";

export default function BrandLogo({ size = 36 }: { size?: number }) {
  const [imgError, setImgError] = useState(false);
  const logoUrl = getWebsiteLogoUrl(getWebsiteBaseUrl());

  if (imgError) {
    return (
      <div
        aria-hidden="true"
        style={{ width: size, height: size }}
        className="shrink-0 rounded-xl bg-gradient-to-br from-[#f3d46b] via-[#D4AF37] to-[#9b7714] text-[#0B0F17] font-extrabold text-sm grid place-items-center shadow"
      >
        HM
      </div>
    );
  }

  return (
    <img
      src={logoUrl}
      alt={`${BRAND.name} logo`}
      width={size}
      height={size}
      onError={() => setImgError(true)}
      className="shrink-0 rounded-xl object-cover border border-[#D4AF37]/40 bg-[#121826]"
      style={{ width: size, height: size }}
    />
  );
}
