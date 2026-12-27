import { mount } from "svelte";
import "@fontsource-variable/lexend";
import "./styles/tokens.css";
import "./styles/base.css";
import App from "./ui/App.svelte";

mount(App, { target: document.querySelector("#app")! });
