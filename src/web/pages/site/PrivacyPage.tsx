import type { FC } from "hono/jsx";
import { SiteLayout } from "./SiteLayout.js";
import type { Viewer } from "../../auth/session.js";

// The privacy policy: what the site keeps about the people who use it, in
// plain words. It has the frame of every other page and is reached from the
// navbar's menu. It should stay true to the code: if what is collected
// changes (see src/web/auth/, src/web/limits.ts), this page changes with it.
export const PrivacyPage: FC<{ viewer?: Viewer | null }> = ({ viewer }) => (
  <SiteLayout title="Privacy Policy" current="privacy" viewer={viewer}>
    <article class="analysis prose">
      <div class="analysis-head">
        <h1 class="analysis-title">Privacy Policy</h1>
      </div>
      <p class="prose-date">Last updated November 25, 2026</p>

      <p>
        Silly Goose (sillygoose.tv) is run by Jonathan Powers. This page says what the site keeps about you, why, and how to have it removed. The short version: if you sign in we keep your email address, and if you share something or put it on your public profile, the name you chose to show there. That is all we know about you.
      </p>

      <h2>If you sign in</h2>
      <p>You can use Silly Goose without an account. If you choose to sign in, with Google, with Apple or with a link sent to your email, we keep:</p>
      <ul>
        <li>Your email address. It is also your Silly Goose username.</li>
        <li>If you used Google or Apple, the identifier they use for your account, so we can recognise you the next time you sign in.</li>
      </ul>
      <p>We do not ask Google or Apple for your name, your picture, your contacts or anything else, and we never see your password for either.</p>
      <p>If you sign in with Apple and choose "Hide My Email", the address we receive is the private relay address Apple creates for you, not your real one.</p>
      <p>If you sign in by email, we send a one-time sign-in link to the address you give. There is no password. We keep a record that a link was sent to that address, and whether it was used.</p>
      <p>Whichever ways you sign in, the same email address always leads to the same Silly Goose account.</p>
      <p>While you are signed in, we also keep what fills your Notebook: the insights you pin and the things you hide, each with the time. Only you can see your Notebook. Nothing in it is shown to other visitors or shared with anyone.</p>
      <p>We also keep a record of the videos whose analysis you open and the insights whose moment in the video you play, each with the time. We use it to see how the site is used. It is not shown to other visitors or shared with anyone.</p>
      <p>Shuffle shows insights one at a time. So that it never shows you the same one twice, it keeps a list of the insights it has shown you, each with the time, on your account. You can clear it with "Start Over From the Top" when you reach the end. Your account also keeps the Shuffle filters you last chose (which kinds of insight, and how recent), so they are the same on every device.</p>
      <p>If you share an insight, we keep the share: what you shared, the name you chose to show on it, your note and any wording you changed on it, where you set the video to start, and when you made it. A share is public. Anyone with its link can see it, and it can be shown on other websites. Your email address is never shown on it. You can change the name, the note or the wording, or delete the share, at any time. Your shares are listed in your Notebook. We count how often each share is opened, without recording who opened it. Its video loads from YouTube only when someone presses play.</p>
      <p>If you press the heart on an insight, or Share under a video’s title, it goes on your public profile, at sillygoose.tv/@ and an address of your own. Your profile shows your name, that address, the line about you if you write one, the month you joined, and everything you have put on it, each with your comment if you add one. A profile is public: anyone with its link can see it. Your email address is never shown on it. The first time you add something, we give you a made-up name and an address made from it; you can change either, and the line about you, at any time, and take anything off your profile.</p>
      <p>We use your email address only to identify your account. We do not send marketing email, and we do not sell or share your address with anyone.</p>

      <h2>Cookies</h2>
      <p>Silly Goose sets a cookie only when you sign in: one that keeps you signed in on that browser for up to sixty days, and a short-lived one used during the sign-in itself. Logging out removes the first. If you close the "early research preview" note without signing in, a cookie remembers that until you close your browser. If you use Shuffle without signing in, a cookie holding a random number, with nothing about you in it, lets Shuffle keep its list of the insights it has shown you on that browser, for up to a year. If you then sign in, that list moves to your account and the cookie is removed. We do not use advertising or tracking cookies.</p>
      <p>The site also keeps a few preferences in your browser's own storage, such as whether "Ask My AI" opens Claude in the desktop app or the browser. They stay in your browser and are never sent to us. If you press Pin in Shuffle, or the heart or Share on an analysis page, before signing in, your browser also remembers that insight or video until you sign in, so it can go through.</p>
      <p>Cloudflare, which protects the site from abuse, may set a cookie of its own to tell people from bots.</p>

      <h2>Videos you submit</h2>
      <p>When you paste a YouTube link, the video's public transcript is analysed and the result is published on the site, where anyone can read it. The analysis is about the video, not about you, and it does not show who asked for it.</p>
      <p>To keep costs in check there is a daily limit on new analyses. To count it, we store a scrambled fingerprint of the internet address a request came from, not the address itself. We do the same to limit how many sign-in emails can be requested, so the form cannot be used to send people unwanted mail.</p>

      <h2>Services we rely on</h2>
      <ul>
        <li>Google, for signing in and for the AI model that analyses transcripts. The model is sent the video's transcript, never your email address.</li>
        <li>Apple, for signing in.</li>
        <li>Resend, which delivers our sign-in emails. It is given your email address and the email itself.</li>
        <li>Supadata, which fetches video transcripts.</li>
        <li>Cloudflare and Heroku, which deliver and host the site. Like any web host, they process the internet address of each request and keep short-lived technical logs.</li>
        <li>YouTube. A video is loaded from YouTube only when you press play, and YouTube's own privacy policy applies to the player. The video thumbnails you see around the site come from our own copy, so browsing Silly Goose does not contact YouTube.</li>
        <li>Claude, by Anthropic, only if you press "Ask My AI" and choose to open it. The prompt about the video (its details, insights and transcript) is handed to Claude in your own account, where Anthropic's privacy policy applies. Nothing about you is added to it.</li>
      </ul>
      <p>We do not use outside analytics or advertising services. The record of use described above is kept in the site’s own database.</p>

      <h2>Deleting your data</h2>
      <p>
        Email <a href="mailto:jp@jpowers.io">jp@jpowers.io</a> from the address you signed in with and we will delete your account and everything tied to it. You can also remove Silly Goose's access at any time from your Google Account's settings, or under "Sign in with Apple" in your Apple Account's settings.
      </p>

      <h2>Changes and contact</h2>
      <p>
        Silly Goose is an early research preview and will change. If what we collect changes, this page will be updated first, with a new date at the top. Questions go to <a href="mailto:jp@jpowers.io">jp@jpowers.io</a>.
      </p>
    </article>
  </SiteLayout>
);
