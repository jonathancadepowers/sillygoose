import type { FC } from "hono/jsx";
import { Layout } from "./Layout.js";

export const Home: FC<{ dbStatus: string }> = ({ dbStatus }) => (
  <Layout>
    <main class="home">
      <h1 class="wordmark">
        Silly<span class="accent">Goose</span>
      </h1>
      <p class="tagline">Hello, world.</p>
      <p class="mono status">
        web <span class="dot ok"></span> db <span class={`dot ${dbStatus === "ok" ? "ok" : "bad"}`}></span>{" "}
        {dbStatus}
      </p>
    </main>
  </Layout>
);
