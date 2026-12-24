import React from 'react';
import { CertificateRecord } from '../../../types';
import { TeacherCrestLogo } from '../../../shared/components/TeacherCrestLogo';
import { NeutralTemplate } from './NeutralTemplate';
import { BoysChampionTemplate } from './BoysChampionTemplate';
import { GirlsPrincessTemplate } from './GirlsPrincessTemplate';
import { ClassicTemplate } from './ClassicTemplate';
import { ElegantTemplate } from './ElegantTemplate';
import { KidsTemplate } from './KidsTemplate';
import { GermanThemedTemplate } from './GermanThemedTemplate';
import { ModernTemplate } from './ModernTemplate';
import { RoyalEmeraldTemplate } from './RoyalEmeraldTemplate';
import { SpaceExplorerTemplate } from './SpaceExplorerTemplate';
import { GoldenOlympicTemplate } from './GoldenOlympicTemplate';
import { IslamicHeritageTemplate } from './IslamicHeritageTemplate';
import { FutureTechTemplate } from './FutureTechTemplate';
import { VintageScrollTemplate } from './VintageScrollTemplate';
import { CustomAIBackgroundTemplate } from './CustomAIBackgroundTemplate';

interface CertificateRendererProps {
  certificate: Partial<CertificateRecord>;
  elementId?: string;
  className?: string;
}

export const CertificateRenderer: React.FC<CertificateRendererProps> = ({
  certificate,
  elementId = 'certificate-render-target',
  className = ''
}) => {
  const templateId = certificate.template || certificate.templateId || 'classic';
  const isCustomBg = !!certificate.customBackgroundUrl || templateId === 'custom_ai_bg' || String(templateId).startsWith('ai_bg_');
  const hasCustomMaxWidth = className.includes('max-w-') || className.includes('w-[');

  return (
    <div
      id={elementId}
      className={`w-full ${hasCustomMaxWidth ? '' : 'max-w-4xl'} mx-auto overflow-hidden rounded-xl shadow-lg relative ${className}`}
    >
      {/* Teacher crest seal (2026-12-01, Abdo: the certificate PDF carries
          his logo): a seal at the top-right corner, INSIDE the captured
          element so html2canvas includes it in every PDF/PNG export. It
          sits BELOW the corner ornaments (top-16 clears the tallest
          top-7 + 32px ornament) and clear of every template's centred
          emblem/title — the old top-centre spot (top-2 left-1/2) sat
          exactly on top of the Classic gold Award circle and looked like
          two circles on top of each other (P2-3, review 2026-12-02).
          Size md (96–112px, ~9% of the 1200px export) so the seal reads
          on A4 — the old card size (56–64px) was under 5% and looked
          tiny in the PDF. Solid dark medallion (showFrameRing=false) —
          no radial gradient, so the white crest stays crisp. */}
      <div className="absolute top-16 right-6 z-20 pointer-events-none" aria-hidden="true">
        <TeacherCrestLogo size="md" showFrameRing={false} />
      </div>
      {isCustomBg ? (
        <CustomAIBackgroundTemplate certificate={certificate} />
      ) : (
        <>
          {(templateId === 'boys' || templateId === 'boys_champion') && (
            <BoysChampionTemplate certificate={certificate} />
          )}
          {(templateId === 'girls' || templateId === 'girls_princess') && (
            <GirlsPrincessTemplate certificate={certificate} />
          )}
          {templateId === 'royal_emerald' && <RoyalEmeraldTemplate certificate={certificate} />}
          {templateId === 'golden_olympic' && <GoldenOlympicTemplate certificate={certificate} />}
          {templateId === 'space_explorer' && <SpaceExplorerTemplate certificate={certificate} />}
          {templateId === 'islamic_heritage' && <IslamicHeritageTemplate certificate={certificate} />}
          {templateId === 'future_tech' && <FutureTechTemplate certificate={certificate} />}
          {templateId === 'vintage_scroll' && <VintageScrollTemplate certificate={certificate} />}
          {templateId === 'elegant' && <ElegantTemplate certificate={certificate} />}
          {templateId === 'kids' && <KidsTemplate certificate={certificate} />}
          {templateId === 'german_themed' && <GermanThemedTemplate certificate={certificate} />}
          {templateId === 'modern' && <ModernTemplate certificate={certificate} />}
          {templateId === 'classic' && <ClassicTemplate certificate={certificate} />}
          {(templateId === 'neutral' ||
            ![
              'boys',
              'boys_champion',
              'girls',
              'girls_princess',
              'royal_emerald',
              'golden_olympic',
              'space_explorer',
              'islamic_heritage',
              'future_tech',
              'vintage_scroll',
              'elegant',
              'kids',
              'german_themed',
              'modern',
              'classic'
            ].includes(templateId)) && <NeutralTemplate certificate={certificate} />}
        </>
      )}
    </div>
  );
};

