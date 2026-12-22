import { describe, expect, it } from "vitest";
import { ARTIFACTS } from "./events";
import { SKETCH_MAX, safeSketch } from "./sketch";

const OK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect x="10" y="10" width="380" height="40" fill="none" stroke="#000"/><text x="20" y="35">Export report</text></svg>`;

describe("safeSketch (pesanan C4 a)", () => {
  it("is the run folder's sketch.svg", () => expect(ARTIFACTS.sketch).toBe("sketch.svg"));
  it("keeps a plain wireframe, with or without an XML line", () => {
    expect(safeSketch(`\n${OK}\n`)).toBe(OK);
    expect(safeSketch(`<?xml version="1.0"?>\n${OK}`)).not.toBeNull();
  });
  it("refuses anything that could run, load or point elsewhere, and what is not one SVG", () => {
    for (const bad of [
      OK.replace("</svg>", "<script>alert(1)</script></svg>"), OK.replace("<rect", '<rect onclick="x()"'), OK.replace("<rect", "<rect onload = 'x'"),
      OK.replace("</svg>", '<image href="https://x.test/a.png"/></svg>'), OK.replace("</svg>", '<a href="https://x.test">x</a></svg>'),
      OK.replace("</svg>", "<foreignObject><div>x</div></foreignObject></svg>"), OK.replace("</svg>", "<style>@import 'x.css'</style></svg>"),
      OK.replace('fill="none"', 'fill="url(#g)"'), OK.replace("</svg>", '<use xlink:href="#a"/></svg>'), `<!DOCTYPE svg [<!ENTITY x "y">]>${OK}`,
      OK.replace(' xmlns="http://www.w3.org/2000/svg"', ""), "<html><body>x</body></html>", "# Design", "", `${OK}<svg></svg>x`, OK.replace("Export report", "x".repeat(SKETCH_MAX)), 42, null,
    ]) expect(safeSketch(bad)).toBeNull();
  });
});
