import React from 'react';
import { resolveCertificateTeacherName } from '../../../utils/teacherUtils';

interface CertificateTeacherSignatureProps {
  name?: string;
  teacherName?: string;
  isRtl?: boolean;
  className?: string;
  color?: string;
  lang?: string;
  language?: string;
  signatureUrl?: string;
  title?: string;
}

export const CertificateTeacherSignature: React.FC<CertificateTeacherSignatureProps> = ({
  name,
  teacherName,
  isRtl = false,
  className = '',
  color,
  lang,
  language,
  signatureUrl
}) => {
  // Team34: branding always shows — blank/whitespace/generic signer
  // names ('Teacher', 'Lehrer/in', 'المعلم', …) resolve to the brand
  // name instead of printing a placeholder or nothing.
  const resolvedName = resolveCertificateTeacherName(
    { teacherName: name, instructorName: teacherName },
    lang || language || (isRtl ? 'ar' : undefined)
  );
  const isArabicText = isRtl || /[\u0600-\u06FF]/.test(resolvedName);
  // Team34: signatureUrl was accepted but never rendered — an uploaded
  // signature image silently vanished from every certificate. Render
  // it above the printed name (name always stays, image is additive).
  const safeSignatureUrl =
    signatureUrl && /^(data:image\/|blob:|https?:\/\/|\/)/i.test(signatureUrl.trim())
      ? signatureUrl.trim()
      : '';
  const signatureImg = safeSignatureUrl ? (
    <img
      src={safeSignatureUrl}
      alt=""
      aria-hidden="true"
      draggable={false}
      className="block mx-auto h-8 sm:h-10 w-auto max-w-[160px] object-contain pointer-events-none select-none"
    />
  ) : null;

  if (isArabicText) {
    return (
      <span className="inline-flex flex-col items-center">
        {signatureImg}
        <span
          dir="rtl"
          className={`font-arabic-signature font-bold text-xs sm:text-base tracking-normal select-text leading-tight drop-shadow-2xs ${className}`}
          style={{
            fontFamily: "'Aref Ruqaa', 'Amiri', 'Alexandria', serif",
            textRendering: 'geometricPrecision',
            ...(color ? { color } : {})
          }}
        >
          {resolvedName}
        </span>
      </span>
    );
  }

  return (
    <span className="inline-flex flex-col items-center">
      {signatureImg}
      <span
        dir="ltr"
        className={`font-signature font-semibold text-base sm:text-2xl tracking-wide select-text leading-none drop-shadow-2xs inline-block transform -rotate-1 ${className}`}
        style={{
          fontFamily: "'Dancing Script', 'Great Vibes', 'Alex Brush', 'Caveat', 'Pinyon Script', cursive",
          textRendering: 'geometricPrecision',
          ...(color ? { color } : {})
        }}
      >
        {resolvedName}
      </span>
    </span>
  );
};
