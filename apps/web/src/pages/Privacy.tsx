import { LegalContact, LegalDocument, LegalList, LegalSubheading, LEGAL_LINK_CLASS, type LegalSection } from '@/components/LegalDocument';
import { Link } from 'react-router-dom';
import { LEGAL } from '@/lib/legal';

// Every statement below describes something the code does today (what the API stores, what
// leaves the server and when, the one cookie, the one localStorage key). When any of that
// changes — a new provider, a new stored field, analytics, a new third-party request from
// the page — change the matching paragraph and move `LEGAL.effectiveDate`.
const SECTIONS: LegalSection[] = [
  {
    id: 'scope',
    title: 'Who we are and what this covers',
    body: (
      <>
        <p>
          a-RSS is an RSS reader. You tell it which feeds to follow; it collects the articles those
          feeds publish, and when you open one it can produce a short summary of it using an
          artificial intelligence (“AI”) provider and read it aloud. The service is operated by{' '}
          {LEGAL.operator} (“a-RSS”, “we”, “us”, “our”).
        </p>
        <p>
          This Privacy Policy explains what information we handle when you use the a-RSS website,
          the a-RSS apps for iPhone, iPad, Mac and CarPlay, and the servers behind them (together,
          the “Service”), why we handle it, who else is involved, and what choices you have. It is
          part of, and should be read with, our{' '}
          <Link to="/terms" className={LEGAL_LINK_CLASS}>Terms and Conditions</Link>.
        </p>
        <p>
          For the purposes of data protection laws such as the EU and UK General Data Protection
          Regulation (“GDPR”), we are the controller of the personal information described here.
          If you do not agree with this policy, please do not use the Service.
        </p>
      </>
    ),
  },
  {
    id: 'summary',
    title: 'The short version',
    body: (
      <>
        <LegalList
          items={[
            <>We collect what the Service needs to work: your email address, your sign-in details, the feeds you follow, and which articles you have read.</>,
            <>We do not sell your information, show advertising, or use analytics or tracking tools that follow you across sites.</>,
            <>When you ask for a summary, the text of that article is sent to the AI provider selected in your settings. Your name, email address and account identifier are not sent with it.</>,
            <>Keys you add for AI or speech providers are encrypted before they are stored and are never shown back to you in full.</>,
            <>The website sets one cookie, which keeps you signed in. Nothing else.</>,
            <>You can delete your account, and everything stored for it, yourself in Settings at any time.</>,
          ]}
        />
        <p>The rest of this document is the detail behind those points.</p>
      </>
    ),
  },
  {
    id: 'collect',
    title: 'Information we collect',
    body: (
      <>
        <LegalSubheading>Account information</LegalSubheading>
        <p>
          To create an account we need an email address. Depending on how you sign in, we also
          hold:
        </p>
        <LegalList
          items={[
            <><strong className="font-semibold">A password.</strong> We store only a salted one-way hash of it (Argon2id). We cannot read your password and cannot recover it for you.</>,
            <><strong className="font-semibold">A sign-in link.</strong> If you ask for a “magic link”, we email you a single-use link. We keep a hash of the link’s token until it is used or expires.</>,
            <><strong className="font-semibold">Sign in with Google or Apple.</strong> Google or Apple gives us a signed token containing an identifier for your account with them, your email address and, where they provide it, your name. We store the identifier, the email address and the name. We never receive your Google or Apple password. If you use Apple’s “Hide My Email”, we receive the relay address Apple creates for you.</>,
            <><strong className="font-semibold">A display name</strong>, if you or your sign-in provider supplied one.</>,
          ]}
        />

        <LegalSubheading>Your reading setup and activity</LegalSubheading>
        <LegalList
          items={[
            <>The feeds you follow (their addresses and titles), the categories you sort them into, and per-feed options you set.</>,
            <>Feed lists you import. When you upload an OPML file we read the feeds listed in it and add them to your account; we do not keep the file.</>,
            <>Which articles you have read, marked as read, or dismissed, and when.</>,
            <>Which articles you have asked us to summarise, and the resulting summaries.</>,
          ]}
        />
        <p>
          Taken together, a list of feeds and a reading history can say something about your
          interests. We treat it as personal information and use it only to show you your own
          reading list.
        </p>

        <LegalSubheading>Provider settings and keys</LegalSubheading>
        <p>
          You may connect your own account with an AI provider (for summaries) or a speech provider
          (for reading aloud). For each one we store your choice of provider, any model, voice or
          endpoint you selected, and the API key you entered. Keys are encrypted with AES-256-GCM
          before they are written to our database, are decrypted only at the moment a request is
          made to that provider on your behalf, and are never sent back to your browser or app: the
          settings screen shows only the last four characters so you can tell keys apart.
        </p>

        <LegalSubheading>Content we fetch for you</LegalSubheading>
        <p>
          For each feed you follow, our servers download the feed and the articles it links to, and
          store their text, layout and lead image so they can be shown to you and summarised. This
          material comes from publishers, not from you, and is generally not personal information
          about you, although it is stored against your account.
        </p>

        <LegalSubheading>Session and technical information</LegalSubheading>
        <LegalList
          items={[
            <>A session record: a hash of the token that keeps you signed in, and its expiry date.</>,
            <>The information any internet request carries, such as your IP address. Our servers and the companies that host them process it to deliver the Service, to limit abusive volumes of requests, and to keep the Service secure.</>,
            <>Operational logs: the address requested within the Service, the time, the outcome, and error details. Logs can include the identifiers of the articles that were requested.</>,
          ]}
        />

        <LegalSubheading>What we do not collect</LegalSubheading>
        <p>
          We do not collect your precise location, your contacts, your photos, advertising
          identifiers, or payment card details. The Service does not ask for sensitive categories
          of information such as health data or government identifiers, and you should not put
          such information into it.
        </p>
      </>
    ),
  },
  {
    id: 'use',
    title: 'How we use information, and on what legal basis',
    body: (
      <>
        <p>We use the information described above to:</p>
        <LegalList
          items={[
            <><strong className="font-semibold">Provide the Service</strong>: create and secure your account, keep you signed in, fetch your feeds on a schedule, show your reading list, keep track of what you have read, and produce summaries and audio when you ask for them. Legal basis: performance of our contract with you (the Terms and Conditions).</>,
            <><strong className="font-semibold">Send you service email</strong>: sign-in links and, rarely, important notices about your account or these documents. We do not send marketing email. Legal basis: performance of our contract with you.</>,
            <><strong className="font-semibold">Keep the Service safe and working</strong>: rate limiting, preventing abuse, diagnosing faults, and fixing errors. Legal basis: our legitimate interest in running a secure and reliable service.</>,
            <><strong className="font-semibold">Comply with the law</strong> and respond to lawful requests, and establish, exercise or defend legal claims. Legal basis: legal obligation and our legitimate interests.</>,
          ]}
        />
        <p>
          Where we rely on your consent for something (for example, sending article text to an AI
          provider that you have chosen and configured), you can withdraw it at any time by changing
          the setting or removing the key. Withdrawing consent does not affect what was done before.
        </p>
        <p>
          We do not use your information for advertising or profiling, we do not make decisions
          about you by automated means that have legal or similarly significant effects, and we do
          not use your information or your reading history to train AI models.
        </p>
      </>
    ),
  },
  {
    id: 'ai',
    title: 'AI summaries and reading aloud',
    body: (
      <>
        <p>
          These are the two features that send content to other companies, so they are described
          separately. Neither runs in the background: a summary is requested when you open an
          article that does not have one yet, and audio is requested when you press the read-aloud
          button.
        </p>

        <LegalSubheading>Summaries</LegalSubheading>
        <p>
          To summarise an article, our servers send its title, author line, publication date and
          text to the AI provider selected in your settings, and store the summary that comes back.
          The request does not include your name, email address or account identifier, and it is
          made from our servers, so the provider sees our server’s network address and not yours.
        </p>
        <LegalList
          items={[
            <><strong className="font-semibold">Your own provider.</strong> You can connect Anthropic (Claude), OpenAI (ChatGPT), Google Gemini, DeepSeek, Qwen (Alibaba Cloud), Kimi (Moonshot AI), or any other service that speaks the same protocol. Requests are made with your key, under your account with that company, and are handled under its terms and privacy policy, including its rules on retention and on whether inputs are used to improve its models. Some of these companies process data outside your country, including in the United States and China.</>,
            <><strong className="font-semibold">The Default provider.</strong> Where we offer it, the “Default” option uses Google’s Gemini API through our own account, so you do not need a key. Google then processes the article text as our service provider, under the terms that apply to its API.</>,
            <><strong className="font-semibold">A custom endpoint.</strong> If you enter the address of your own server, article text goes wherever that address points. You are responsible for that server.</>,
            <><strong className="font-semibold">On your device.</strong> On Apple devices that support it, you can choose to have summaries written by Apple Intelligence on the device itself. In that case the article text is not sent to an AI provider; the finished summary is uploaded to our servers so that it appears on your other devices.</>,
          ]}
        />
        <p>
          Summaries are generated by machines and may be wrong. See the Terms and Conditions.
        </p>

        <LegalSubheading>Reading aloud</LegalSubheading>
        <p>
          By default, reading aloud uses the speech voices built into your browser or device, and
          the text does not pass through our servers for that purpose. Some browsers produce speech
          using their maker’s online service; that is governed by the browser’s own privacy terms.
        </p>
        <p>
          If you select ElevenLabs and add your key, the text to be read is sent through our
          servers to ElevenLabs using your key, and the audio is passed straight back to you. We do
          not keep the audio. ElevenLabs handles the text under its own terms and privacy policy.
        </p>
      </>
    ),
  },
  {
    id: 'sharing',
    title: 'Who else is involved',
    body: (
      <>
        <p>
          We do not sell or rent personal information, and we do not share it for advertising.
          Information reaches other parties only in these situations:
        </p>
        <LegalList
          items={[
            <><strong className="font-semibold">Infrastructure providers.</strong> Companies that host our servers, database and image storage, and the service that delivers our sign-in emails, process information on our behalf and under our instructions.</>,
            <><strong className="font-semibold">AI and speech providers</strong>, as described in the previous section.</>,
            <><strong className="font-semibold">Google and Apple</strong>, if you choose to sign in with them. They learn that you signed in to a-RSS, under their own privacy policies. The sign-in page loads Google’s sign-in script, which may set Google’s own cookies.</>,
            <><strong className="font-semibold">Google Fonts.</strong> The website loads its typefaces from Google’s font service, so your browser makes a request to Google that includes your IP address. No cookie is involved.</>,
            <><strong className="font-semibold">Publishers and web archives.</strong> Our servers request feeds and articles from the sites that publish them and, when an article cannot be retrieved directly, from public web archives such as the Internet Archive. Those requests contain the address of the feed or article and come from our servers; they contain nothing that identifies you.</>,
            <><strong className="font-semibold">Images inside articles.</strong> Pictures in the body of an article are loaded by your browser or app directly from the publisher’s servers, as they would be if you visited the site, so the publisher receives your IP address. The website does not tell the publisher which page you came from.</>,
            <><strong className="font-semibold">Links you follow.</strong> When you open an article at its source, you leave a-RSS and the publisher’s own privacy practices apply.</>,
            <><strong className="font-semibold">Legal reasons.</strong> We may disclose information if we believe in good faith that the law requires it, or that it is necessary to protect the rights, safety or property of our users, the public, or ourselves.</>,
            <><strong className="font-semibold">A change of operator.</strong> If the Service is transferred to another operator, your information may be transferred with it, subject to this policy. We will tell you before that happens.</>,
          ]}
        />
      </>
    ),
  },
  {
    id: 'cookies',
    title: 'Cookies and storage on your device',
    body: (
      <>
        <p>The Service uses the minimum it needs and nothing for tracking or advertising.</p>
        <LegalList
          items={[
            <><strong className="font-semibold">One cookie, <code className="font-mono text-[13px]">arss_refresh</code>.</strong> It holds a random token that keeps you signed in. It cannot be read by scripts on the page, is sent only to the sign-in part of our own servers, lasts up to 30 days, and is replaced each time it is used. It is strictly necessary, so we do not ask for consent to set it. Signing out removes it.</>,
            <><strong className="font-semibold">One browser setting, <code className="font-mono text-[13px]">arss-theme</code>.</strong> Your choice of light, dark or system appearance is kept in your browser’s local storage. It never leaves your device.</>,
            <><strong className="font-semibold">In the apps.</strong> The same session token is kept in the system’s cookie store and in the device Keychain, and your appearance and on-device summary preferences are kept in the app’s settings on the device.</>,
          ]}
        />
        <p>
          We do not use analytics cookies, advertising cookies, tracking pixels, fingerprinting, or
          third-party analytics software. Because we do not track you across sites, the Service
          does not change its behaviour in response to “Do Not Track” or Global Privacy Control
          signals: there is nothing for them to switch off.
        </p>
      </>
    ),
  },
  {
    id: 'retention',
    title: 'How long we keep information',
    body: (
      <>
        <LegalList
          items={[
            <><strong className="font-semibold">Your account, feeds, categories and reading history</strong> are kept for as long as you have an account.</>,
            <><strong className="font-semibold">Articles and summaries</strong> are kept while you follow the feed they came from. Removing a feed removes the articles stored for it in your account.</>,
            <><strong className="font-semibold">Provider keys</strong> are kept until you remove or replace them in Settings, or delete your account.</>,
            <><strong className="font-semibold">Session records</strong> are deleted automatically when they expire (up to 30 days after you last used that session) or when you sign out. Sign-in links expire shortly after they are sent.</>,
            <><strong className="font-semibold">Logs</strong> are kept for a limited period for security and troubleshooting and then deleted.</>,
          ]}
        />
        <p>
          When you delete your account in Settings, your account record, feeds, categories, stored
          articles and summaries, reading history, provider keys and sessions are removed from our
          database immediately, and this cannot be undone. Copies of article images that were
          cached for you are not tied to your identity and may remain in storage, and copies of
          deleted data may remain in backups, for a limited further period before they are
          overwritten. We may keep information where we must do so to comply with the law or to
          resolve a dispute.
        </p>
      </>
    ),
  },
  {
    id: 'security',
    title: 'Security',
    body: (
      <>
        <p>
          We take reasonable technical and organisational measures to protect your information.
          Among them: passwords are stored only as Argon2id hashes; provider keys are encrypted at
          rest; session tokens are stored only as hashes and rotated on every use; the short-lived
          token your browser uses to call the Service is kept in memory rather than in storage;
          sign-in attempts are rate limited; every request for your data is checked against your
          account; and connections to the Service are encrypted in transit.
        </p>
        <p>
          No system is perfectly secure, and we cannot guarantee that your information will never
          be accessed, disclosed, altered or destroyed. Choose a password you do not use elsewhere,
          and tell us promptly at <LegalContact /> if you believe your account has been
          compromised. If we become aware of a breach that is likely to put your rights at risk, we
          will notify you and the relevant authorities as the law requires.
        </p>
      </>
    ),
  },
  {
    id: 'rights',
    title: 'Your choices and rights',
    body: (
      <>
        <LegalSubheading>Things you can do yourself</LegalSubheading>
        <LegalList
          items={[
            <>Add, change or remove feeds and categories, and export your feed list as an OPML file, from the Sources page.</>,
            <>Change which AI or speech provider is used, and remove any key you have stored, in Settings.</>,
            <>Change your password in Settings, and sign out to end a session.</>,
            <>Delete your account and all of the data stored for it, in Settings on the website or in the apps. Deletion is immediate and permanent.</>,
          ]}
        />

        <LegalSubheading>Things you can ask us to do</LegalSubheading>
        <p>
          Depending on where you live, the law may give you the right to: know whether we hold
          information about you and receive a copy of it; have inaccurate information corrected;
          have your information deleted; restrict or object to how we use it; receive it in a
          portable format; and withdraw consent you have given. To exercise any of these, write
          to <LegalContact /> from the email address on your account.
          We will respond within one month, or sooner where the law requires, and may need to
          confirm that the request comes from you. We will not treat you differently for exercising
          your rights.
        </p>

        <LegalSubheading>European Economic Area, United Kingdom and Switzerland</LegalSubheading>
        <p>
          You have the rights listed above under the GDPR and equivalent laws, and the right to
          lodge a complaint with the data protection authority where you live or work. We would
          appreciate the chance to address your concern first.
        </p>

        <LegalSubheading>California and other US states</LegalSubheading>
        <p>
          We do not “sell” or “share” personal information as those terms are defined in the
          California Consumer Privacy Act, and we have not done so in the preceding twelve months.
          We do not use or disclose sensitive personal information for purposes that would give
          rise to a right to limit its use. The categories of information we collect, the purposes
          we use them for, and the categories of recipients are set out in the sections above.
          You may make a request yourself or through an authorised agent.
        </p>
      </>
    ),
  },
  {
    id: 'transfers',
    title: 'International transfers',
    body: (
      <>
        <p>
          Our servers, our infrastructure providers, and the AI and speech providers you choose may
          be located in countries other than your own, including the United States, whose data
          protection laws may differ from those where you live. Where the law requires it, we rely
          on appropriate safeguards for such transfers, such as standard contractual clauses or an
          adequacy decision. When you connect your own provider, the transfer to that provider is
          made at your direction, under your agreement with it.
        </p>
      </>
    ),
  },
  {
    id: 'children',
    title: 'Children',
    body: (
      <>
        <p>
          The Service is not directed to children. You must be at least 13 years old, or the
          minimum age required to consent to the processing of personal information in your
          country if that is higher (16 in some countries), to create an account. We do not
          knowingly collect personal information from anyone younger. If you believe a child has
          given us personal information, write to <LegalContact /> and we will delete it.
        </p>
      </>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    body: (
      <>
        <p>
          We may update this policy as the Service changes or the law requires. The date at the top
          of the page shows when it last changed. If a change materially affects how we handle your
          information, we will give you reasonable notice, for example by email or by a notice in
          the Service, before it takes effect. Continuing to use the Service after a change takes
          effect means the updated policy applies to you.
        </p>
      </>
    ),
  },
  {
    id: 'contact',
    title: 'Contact',
    body: (
      <>
        <p>
          Questions, requests and complaints about privacy can be sent to <LegalContact />. Please
          do not include passwords or provider keys in your message.
        </p>
      </>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalDocument
      title="Privacy Policy"
      lede="What a-RSS knows about you, what it does with it, and who else is involved. Written to describe what the software actually does."
      sections={SECTIONS}
    />
  );
}
