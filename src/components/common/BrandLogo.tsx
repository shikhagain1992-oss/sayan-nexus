import React, { useState, useEffect } from 'react';
import { Camera } from 'lucide-react';
import { resolvePublicAssetUrl } from '../../lib/apiClient';
import { sanitizeExternalUrl } from '../../utils/nexusLogic';

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        width="30"
        height="30"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="36" height="36" rx="10" className="fill-[#0B1324] dark:fill-[#0A84FF]" />
        <path
          d="M11 23.5L11 12.5L18 19.5L25 12.5V23.5"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M11 23.5L18 27L25 23.5"
          stroke="#60A5FA"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="dark:stroke-white/80"
        />
      </svg>
      {!compact && (
        <span className="font-semibold tracking-tight text-base text-[#0B1324] dark:text-white" style={{ fontFamily: 'var(--font-display)' }}>
          SAYAN NEXUS
        </span>
      )}
    </span>
  );
}

interface ProfilePhotoFrameProps {
  photoUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  onEditClick?: () => void;
  showUploadHint?: boolean;
}

/**
 * Displays Sayan Gain's real uploaded photograph (either CMS Firestore URL or assets/images/profile-photo.jpg).
 * Strictly never invents a fake person's face; renders a crisp monogram frame when no real photo is supplied yet.
 */
export function ProfilePhotoFrame({
  photoUrl,
  size = 'lg',
  onEditClick,
  showUploadHint = true,
}: ProfilePhotoFrameProps) {
  const defaultLocalPath = resolvePublicAssetUrl('assets/images/profile-photo.jpg');
  const candidateSrc = sanitizeExternalUrl(photoUrl) || defaultLocalPath;
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [candidateSrc]);

  const dimClasses =
    size === 'sm'
      ? 'w-14 h-14'
      : size === 'md'
        ? 'w-32 h-32 md:w-40 md:h-40'
        : 'w-44 h-44 sm:w-52 sm:h-52 lg:w-60 lg:h-60';

  const hasValidPhoto = Boolean(candidateSrc) && !imgError;

  return (
    <div className="relative inline-flex flex-col items-center">
      <div
        className={`${dimClasses} relative rounded-full p-1 bg-gradient-to-tr from-[#0071E3] via-[#3B82F6] to-[#0B1324] dark:from-[#0A84FF] dark:via-[#60A5FA] dark:to-[#1E293B] shadow-lg`}
      >
        <div className="w-full h-full rounded-full overflow-hidden bg-white dark:bg-[#0D1528] flex items-center justify-center relative">
          {hasValidPhoto ? (
            <img
              src={candidateSrc}
              alt="Sayan Gain — Full-Stack Developer"
              referrerPolicy="no-referrer"
              loading="eager"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-slate-100 to-slate-200 dark:from-[#111C33] dark:to-[#080E1E] text-center px-3">
              <span
                className={`${size === 'sm' ? 'text-base' : size === 'md' ? 'text-3xl' : 'text-4xl'} font-bold tracking-tight text-[#0B1324] dark:text-white`}
                style={{ fontFamily: 'var(--font-display)' }}
              >
                SG
              </span>
              {size !== 'sm' && showUploadHint && (
                <span className="mt-1.5 text-[11px] leading-snug text-slate-600 dark:text-slate-300 max-w-[140px]">
                  Sayan&apos;s Real Photo Slot
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {onEditClick && (
        <button
          type="button"
          onClick={onEditClick}
          aria-label="Update profile photograph"
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3] rounded px-2 py-1"
        >
          <Camera className="w-3.5 h-3.5" />
          <span>Change Photograph</span>
        </button>
      )}
    </div>
  );
}
