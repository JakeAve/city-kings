import { render } from "svelte/server";
import { expect, test } from "vite-plus/test";
import App from "./App.svelte";

test("the page says which version it is, and that it is unstable", () => {
  const { body } = render(App);
  expect(body).toContain("City Kings 3");
  expect(body).toContain("Beta, unstable");
});
