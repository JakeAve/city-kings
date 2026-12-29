import { render } from "svelte/server";
import { expect, test } from "vite-plus/test";
import App from "./App.svelte";

test("the first screen says which version it is, and that it is beta", () => {
  const { body } = render(App);
  expect(body).toContain("City Kings 3");
  expect(body).toContain("Beta");
});
