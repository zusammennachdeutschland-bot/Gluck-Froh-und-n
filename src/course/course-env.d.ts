// Module declarations for the course's non-code imports. Gluck's tsconfig
// has no resolveJsonModule and vite/client types are not referenced, so the
// course's image and JSON imports need these declarations to typecheck.
// Vite handles all of them at build time; these are types only.
declare module '*.png' {
  const src: string;
  export default src;
}
declare module '*.jpg' {
  const src: string;
  export default src;
}
declare module '*.jpeg' {
  const src: string;
  export default src;
}
declare module '*.webp' {
  const src: string;
  export default src;
}
declare module '*.json' {
  const value: any;
  export default value;
}
