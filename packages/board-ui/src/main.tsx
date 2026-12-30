import { render } from "preact";
import { App } from "./app/App.js";

const root = document.getElementById("app-root");
if (root) render(<App />, root);
