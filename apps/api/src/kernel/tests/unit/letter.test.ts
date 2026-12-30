import { existsSync } from "node:fs";
import { expect, it } from "bun:test";
import { hello, writeLetter } from "../../letter";

const letter = (picture: "team" | "gate" | "office") => writeLetter(hello("Rina Putri"), {
  picture, heading: "A plan just landed on your desk", text: ["Have a look."], about: { title: `#1 <img src=x onerror="a()"> & co`, where: "Clinic" },
  button: { label: "Read the plan", url: "https://app.test/aidlc/requests/1?a=1&b=2" }, note: "Why you got this.",
});

it("greets by first name, or without one", () => {
  expect([hello("Rina Putri"), hello("  "), hello(null)]).toEqual(["Hi Rina,", "Hi there,", "Hi there,"]);
});

it("says the same as text and as HTML, and what people wrote stays text", () => {
  const { text, html } = letter("team");
  expect(text).toBe('Hi Rina,\n\nA plan just landed on your desk.\n\nHave a look.\n\n#1 <img src=x onerror="a()"> & co\nIn Clinic\n\nRead the plan: https://app.test/aidlc/requests/1?a=1&b=2\n\nWhy you got this.\n');
  for (const x of ["Hi Rina,", "A plan just landed on your desk", "Have a look.", "In Clinic", "Read the plan", "Why you got this."]) expect(html).toContain(x);
  expect(html).not.toContain("<img src=x");
  expect(html).toContain("#1 &#60;img src=x onerror=&#34;a()&#34;&#62; &#38; co");
});

it("every picture exists and travels in the email: nothing is fetched from elsewhere", () => {
  for (const picture of ["team", "gate", "office"] as const) {
    const { html, images } = letter(picture);
    expect(images.map((x) => [x.cid, existsSync(x.path)])).toEqual([["mark", true], ["picture", true]]);
    expect([...html.matchAll(/src="([^"]+)"/g)].map((x) => x[1])).toEqual(["cid:mark", "cid:picture"]);
  }
});
