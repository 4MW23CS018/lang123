// Hand-authored handwriting centerlines.
//
// Each key is `${script}:${character}` and each `strokes` entry is one pen
// motion. Coordinates use the tracer's 400 × 400 logical board. Paths are
// reviewed against the actual fitted glyph and must not be generated from
// font contours.

export const HANDWRITING_PATHS = {
  "Kannada:\u0C85": {
    script: "Kannada",
    char: "\u0C85",
    source: "https://commons.wikimedia.org/wiki/File:Kannada-alphabet-a.gif",
    sourceAuthor: "Gopala Krishna A",
    sourceLicense: "CC BY-SA 4.0",
    sourceLicenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    verificationStatus: "provisional",
    verificationNote:
      "Provisional single-motion path based on the supplied centerline. The lower-left loop flows into the bowl, curls around the right side, and turns smoothly into the finishing bar without lifting. Confirm this stroke order with a Kannada handwriting instructor before marking verified.",
    viewBox: "0 0 400 400",
    strokes: [
      {
        // Keep the authored direction; turn decisively into the straight bar.
        preserveEndLength: 110,
        d: "M 85 150 C 91 180, 119 187, 140 176 C 157 167, 166 151, 156 132 C 146 115, 122 104, 99 108 C 80 111, 67 117, 62 134 C 58 145, 44.4 165, 45 170 C 51 220, 86 264, 142 280 C 177 290, 190 290, 258 280 C 315 265, 337 220, 340 169 C 341 145, 357 130, 325 108 C 310 96, 291 99, 276 113 C 253 124, 244 138, 263 151 C 262 160, 278 165, 280 166 C 290 166, 292 182, 280 182 L 196 182",
      },
    ],
  },
};

// Preserve the legacy export while keeping provisional entries out of it.
export const VERIFIED_HANDWRITING_PATHS = Object.fromEntries(
  Object.entries(HANDWRITING_PATHS).filter(
    ([, path]) => path.verificationStatus === "verified",
  ),
);
