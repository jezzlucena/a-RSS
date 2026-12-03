import { LegalContact, LegalDocument, LegalList, LegalSubheading, LEGAL_LINK_CLASS, type LegalSection } from '@/components/LegalDocument';
import { Link } from 'react-router-dom';
import { LEGAL } from '@/lib/legal';

// Like the Privacy Policy, this describes the product as it is: free, bring-your-own provider
// keys plus an optional Default provider, articles fetched from publishers on the reader's
// behalf, machine-written summaries, read aloud and CarPlay. When one of those changes
// (payments, a new kind of content, sharing between users), change the matching section and
// move `LEGAL.effectiveDate`.
const SECTIONS: LegalSection[] = [
  {
    id: 'agreement',
    title: 'Agreement to these terms',
    body: (
      <>
        <p>
          These Terms and Conditions (“Terms”) are an agreement between you and {LEGAL.operator}{' '}
          (“a-RSS”, “we”, “us”, “our”). They govern your use of the a-RSS website, the a-RSS apps
          for iPhone, iPad, Mac and CarPlay, and the servers behind them (together, the
          “Service”).
        </p>
        <p>
          By creating an account, signing in, or otherwise using the Service, you agree to these
          Terms and acknowledge our{' '}
          <Link to="/privacy" className={LEGAL_LINK_CLASS}>Privacy Policy</Link>, which explains
          how we handle your information. If you do not agree, do not use the Service.
        </p>
      </>
    ),
  },
  {
    id: 'service',
    title: 'The Service',
    body: (
      <>
        <p>
          a-RSS is a feed reader. You choose the feeds to follow; the Service checks them
          periodically, retrieves the articles they link to, shows them to you in one place, and,
          when you open an article, can generate a short summary of it and read it aloud.
        </p>
        <p>
          The Service is an independent project offered for personal use. We work to keep it
          available and correct, but we may add, change, limit or remove features, and may suspend
          or discontinue the Service in whole or in part, at any time. Where a change is
          significant and within our control, we will try to give reasonable notice and a chance to
          export your list of feeds.
        </p>
      </>
    ),
  },
  {
    id: 'accounts',
    title: 'Eligibility and your account',
    body: (
      <>
        <LegalList
          items={[
            <>You must be at least 13 years old, or the minimum age of digital consent in your country if that is higher, and able to enter into a binding agreement. If you are under the age of majority where you live, you may use the Service only with the consent of a parent or guardian.</>,
            <>You must provide an email address that you control. Requesting a sign-in link or signing in with Google or Apple creates an account for that email address if one does not exist.</>,
            <>You are responsible for keeping your password, your sign-in links and your devices secure, and for everything done through your account. Tell us promptly at <LegalContact /> if you believe someone else has had access to it.</>,
            <>An account is for one person. Do not share it, sell it, or create accounts by automated means.</>,
          ]}
        />
      </>
    ),
  },
  {
    id: 'your-content',
    title: 'Your feeds and settings',
    body: (
      <>
        <p>
          You decide which feeds the Service follows for you, whether added one at a time or
          imported as a list. You are responsible for those choices: add only feeds you are
          entitled to read, and do not add addresses that are private, that require credentials
          you are not authorised to use, or that point to unlawful material.
        </p>
        <p>
          The list of feeds, categories and preferences you create remains yours. You grant us
          permission to store and process it, and to fetch the feeds and articles it refers to, for
          the sole purpose of providing the Service to you. You can export your feed list at any
          time.
        </p>
      </>
    ),
  },
  {
    id: 'publisher-content',
    title: 'Articles and other publisher content',
    body: (
      <>
        <p>
          Articles, images and other material shown in the Service come from the feeds you follow
          and belong to their publishers or other rights holders. We do not create, review, endorse
          or take responsibility for that material, and showing it to you does not transfer any
          rights in it to you or to us.
        </p>
        <LegalList
          items={[
            <>The Service retrieves articles on your behalf so that you can read them in one place. It is a reading tool, not a source of rights: what you may lawfully do with an article is determined by its publisher’s terms and by the law that applies to you.</>,
            <>Use publisher content for your own personal, non-commercial reading. Do not republish, redistribute, sell, or systematically copy articles, images or summaries obtained through the Service, and do not use the Service to build a dataset or a competing product.</>,
            <>The Service is not a substitute for a subscription. If a publication asks its readers to pay or to register, you are responsible for meeting those requirements. If you value a publication, support it.</>,
            <>We cannot promise that any particular feed or article can be retrieved, that it will be retrieved completely or promptly, or that it will be shown as the publisher intended. Feeds change, break and disappear, and publishers may block automated access.</>,
            <>Links take you to sites we do not control. Their content, terms and privacy practices are their own.</>,
          ]}
        />
      </>
    ),
  },
  {
    id: 'ai',
    title: 'AI summaries and reading aloud',
    body: (
      <>
        <p>
          Summaries are produced by artificial intelligence models operated by third parties, or by
          a model on your device, from the text the Service was able to retrieve. Please use them
          with that in mind:
        </p>
        <LegalList
          items={[
            <><strong className="font-semibold">They can be wrong.</strong> A summary may omit what matters, misstate facts, figures, names or quotations, attribute a view to the wrong person, or describe something the article does not say. It may also be based on an incomplete copy of the article.</>,
            <><strong className="font-semibold">They are not the article.</strong> A summary is an aid to deciding what to read. Read the original before you rely on, quote or act on anything.</>,
            <><strong className="font-semibold">They are not advice.</strong> Nothing in a summary is medical, legal, financial, safety or other professional advice, whatever the subject of the article.</>,
            <><strong className="font-semibold">They are not our opinion.</strong> Summaries reflect neither our views nor those of the provider whose model wrote them.</>,
            <><strong className="font-semibold">They are stored once.</strong> When a summary has been generated for an article it is kept and shown again; it is not regenerated if the article is later corrected.</>,
          ]}
        />
        <p>
          Reading aloud uses synthetic voices, which can mispronounce, misplace emphasis, or skip
          text. The same cautions apply to what you hear.
        </p>
      </>
    ),
  },
  {
    id: 'providers',
    title: 'AI and speech providers, and your keys',
    body: (
      <>
        <LegalSubheading>Your own provider accounts</LegalSubheading>
        <p>
          You may connect your own account with a supported AI or speech provider by entering an
          API key in Settings. When you do:
        </p>
        <LegalList
          items={[
            <>You authorise us to use that key to send requests to that provider on your behalf, for the features you use.</>,
            <>Your relationship with the provider is governed by your agreement with it. You are responsible for complying with its terms and usage policies, and for every charge it makes for requests sent with your key, including requests that fail, are retried, or produce a result you do not like.</>,
            <>You confirm that you are entitled to use the key. Do not enter a key that belongs to someone else or to an employer without permission.</>,
            <>We are not responsible for the availability, speed, cost, output or conduct of any provider, or for changes a provider makes to its models, prices or terms.</>,
            <>If you enter a custom endpoint, you are responsible for the server it points to and for anything sent to it.</>,
          ]}
        />
        <p>
          You can remove a key at any time in Settings. If you think a key has been exposed, revoke
          it with the provider as well.
        </p>

        <LegalSubheading>The Default provider</LegalSubheading>
        <p>
          Where it is offered, the “Default” option lets you generate summaries without your own
          key, using a model and an account that we choose and pay for. It is provided as a
          courtesy, with no commitment as to availability, quality or continuity. We may limit how
          much any account uses it, change the model behind it, or withdraw it at any time, with or
          without notice. Do not use it by automated means or in volumes beyond ordinary personal
          reading.
        </p>
      </>
    ),
  },
  {
    id: 'acceptable-use',
    title: 'Acceptable use',
    body: (
      <>
        <p>You agree not to, and not to help anyone else to:</p>
        <LegalList
          items={[
            <>use the Service in a way that breaks the law or infringes anyone’s rights, including copyright and other intellectual property rights;</>,
            <>use the Service to obtain content you are not authorised to access, or to get around technical measures that control access to content;</>,
            <>access or attempt to access another person’s account or data, or probe, scan or test the Service’s security without our written permission;</>,
            <>interfere with or overload the Service, evade its rate limits, or use it to send traffic to a third party in order to attack, overload or scrape that party;</>,
            <>add feeds or enter endpoint addresses intended to reach private networks, internal systems, or services you do not have the right to use;</>,
            <>access the Service with scripts, bots or other automated tools, other than through the apps and website we provide;</>,
            <>resell, sublicense, rent or provide the Service to others, or use it to offer a commercial service;</>,
            <>copy, modify, reverse engineer or create derivative works of the Service, except to the extent the law allows this despite a contractual restriction;</>,
            <>remove or obscure any notice of ownership, or misrepresent your connection with a-RSS.</>,
          ]}
        />
        <p>
          We may investigate suspected breaches and may remove feeds, limit features, or suspend or
          close an account where we reasonably believe these rules have been broken.
        </p>
      </>
    ),
  },
  {
    id: 'driving',
    title: 'Listening while driving',
    body: (
      <>
        <p>
          The apps can read summaries aloud, including through CarPlay. Your attention belongs on
          the road. Set up what you want to hear before you start moving, do not read or operate
          the app while driving, and always obey traffic laws and the instructions of your vehicle
          and device makers. You use the Service in a vehicle entirely at your own risk.
        </p>
      </>
    ),
  },
  {
    id: 'fees',
    title: 'Fees',
    body: (
      <>
        <p>
          The Service is currently provided free of charge. Charges made by your AI or speech
          provider for use of your own key, and charges from your internet or mobile provider, are
          your responsibility. If we introduce paid features, we will tell you the price and terms
          before you are charged, and nothing you already use will become chargeable without notice
          and your agreement.
        </p>
      </>
    ),
  },
  {
    id: 'ip',
    title: 'Our intellectual property',
    body: (
      <>
        <p>
          The Service, including its software, design, text, the a-RSS name and its logo, belongs
          to us or our licensors and is protected by intellectual property laws. Subject to these
          Terms, we grant you a personal, limited, non-exclusive, non-transferable, revocable
          licence to use the Service, and to install the apps on devices you own or control, for
          your own non-commercial use. All rights not expressly granted are reserved. Parts of the
          Service use open-source software, which is licensed to you under its own terms.
        </p>
        <p>
          If you send us ideas or suggestions, you agree that we may use them without restriction
          and without owing you anything.
        </p>
      </>
    ),
  },
  {
    id: 'copyright',
    title: 'Copyright and other complaints',
    body: (
      <>
        <p>
          We respect the rights of publishers and creators. If you believe that material shown
          through the Service infringes your copyright or other rights, or you are a publisher and
          want the Service to stop retrieving your feed or site, write to <LegalContact /> with:
        </p>
        <LegalList
          items={[
            <>a description of the work or right concerned, and the address of the feed or article in question;</>,
            <>your name and contact details, and, if you are acting for a rights holder, a statement that you are authorised to do so;</>,
            <>a statement that you believe in good faith that the use is not authorised by the rights holder, its agent or the law, and that the information in your notice is accurate.</>,
          ]}
        />
        <p>
          We will review notices promptly and, where appropriate, stop retrieving the material,
          remove stored copies, and close the accounts of people who repeatedly infringe.
        </p>
      </>
    ),
  },
  {
    id: 'app-store',
    title: 'Apps downloaded from the App Store',
    body: (
      <>
        <p>
          If you obtained an a-RSS app from Apple’s App Store, the following also applies. These
          Terms are between you and us, not Apple, and Apple is not responsible for the app or its
          content.
        </p>
        <LegalList
          items={[
            <>Your licence to use the app is limited to Apple-branded devices that you own or control, as permitted by the Usage Rules in the Apple Media Services Terms and Conditions.</>,
            <>Apple has no obligation to provide maintenance or support for the app.</>,
            <>If the app fails to conform to any applicable warranty, you may notify Apple, and Apple will refund the purchase price, if any. To the maximum extent permitted by law, Apple has no other warranty obligation in respect of the app.</>,
            <>Apple is not responsible for addressing any claim by you or a third party relating to the app or your possession or use of it, including product liability claims, claims that the app fails to conform to a legal or regulatory requirement, and claims under consumer protection or similar laws.</>,
            <>Apple is not responsible for investigating, defending, settling or discharging any claim that the app infringes a third party’s intellectual property rights.</>,
            <>You confirm that you are not located in a country subject to a US Government embargo or designated by it as a “terrorist supporting” country, and that you are not on any US Government list of prohibited or restricted parties.</>,
            <>Apple and its subsidiaries are third-party beneficiaries of these Terms and, once you accept them, may enforce them against you as such.</>,
          ]}
        />
      </>
    ),
  },
  {
    id: 'termination',
    title: 'Ending your use of the Service',
    body: (
      <>
        <p>
          You may stop using the Service at any time, and may delete your account yourself in
          Settings, on the website or in the apps. Deletion takes effect immediately, removes your
          feeds, reading history, summaries and stored keys, and cannot be undone. If you cannot
          sign in, write to <LegalContact /> from the email address on the account.
        </p>
        <p>
          We may suspend or close your account, or limit your use of the Service, if you breach
          these Terms, if your use creates risk or legal exposure for us or for others, if we are
          required to by law, or if we discontinue the Service. Where it is reasonable and lawful
          to do so, we will give you notice and an opportunity to export your feed list first.
        </p>
        <p>
          When your account is closed, your licence to use the Service ends and we delete your
          information as described in the Privacy Policy. The sections of these Terms that by
          their nature should survive, including those on publisher content, intellectual
          property, disclaimers, limitation of liability, indemnity and governing law, continue to
          apply.
        </p>
      </>
    ),
  },
  {
    id: 'disclaimers',
    title: 'Disclaimers',
    body: (
      <>
        <p>
          To the maximum extent permitted by law, the Service is provided “as is” and “as
          available”, without warranties of any kind, whether express, implied or statutory,
          including implied warranties of merchantability, fitness for a particular purpose, title,
          non-infringement and quiet enjoyment, and any warranty arising from a course of dealing or
          usage of trade.
        </p>
        <p>Without limiting that, we do not warrant that:</p>
        <LegalList
          items={[
            <>the Service will be uninterrupted, timely, secure or free of errors, or that defects will be corrected;</>,
            <>any feed, article, image, summary or audio will be available, complete, accurate, current or lawful to use for your purpose;</>,
            <>your feeds, reading history, summaries or settings will be preserved. Keep your own export of anything you cannot afford to lose.</>,
          ]}
        />
        <p>
          You rely on publisher content and on AI-generated summaries at your own risk. Some
          jurisdictions do not allow certain warranties to be excluded, so some of the above may not
          apply to you.
        </p>
      </>
    ),
  },
  {
    id: 'liability',
    title: 'Limitation of liability',
    body: (
      <>
        <p>
          To the maximum extent permitted by law, we and our contributors, licensors and service
          providers will not be liable for any indirect, incidental, special, consequential,
          exemplary or punitive damages, or for any loss of profits, revenue, data, goodwill or
          business opportunity, arising out of or relating to the Service or these Terms, whether in
          contract, tort (including negligence), strict liability or otherwise, even if we have
          been told that such damages are possible.
        </p>
        <p>
          This includes, without limitation, loss or damage arising from: your reliance on any
          article, summary or audio; charges incurred with an AI or speech provider through your
          key; the acts, omissions or outages of publishers, providers, app stores or hosting
          companies; unauthorised access to your account that results from your failure to keep
          your credentials secure; and the suspension or discontinuation of the Service.
        </p>
        <p>
          To the maximum extent permitted by law, our total liability for all claims arising out of
          or relating to the Service or these Terms is limited to the greater of (a) the amount you
          paid us for the Service in the twelve months before the event giving rise to the claim,
          and (b) fifty US dollars (US $50).
        </p>
        <p>
          Nothing in these Terms excludes or limits liability that cannot be excluded or limited
          by law, such as liability for death or personal injury caused by negligence, for fraud,
          or for gross negligence or wilful misconduct where the law does not permit its exclusion.
          If you are a consumer, you keep the benefit of any mandatory protections given to you by
          the law of the country where you live.
        </p>
      </>
    ),
  },
  {
    id: 'indemnity',
    title: 'Indemnity',
    body: (
      <>
        <p>
          To the extent permitted by law, you agree to indemnify and hold us harmless from claims,
          losses, liabilities and reasonable costs (including legal fees) brought by a third party
          and arising from: the feeds or endpoints you add to the Service; your use of publisher
          content or summaries in breach of these Terms or of someone else’s rights; your use of a
          provider key; or your breach of these Terms or of the law. We will tell you promptly
          about any such claim and will not settle it in a way that imposes obligations on you
          without your consent. This section does not apply to consumers where the law does not
          allow it.
        </p>
      </>
    ),
  },
  {
    id: 'law',
    title: 'Governing law and disputes',
    body: (
      <>
        <p>
          Most concerns can be resolved by writing to <LegalContact />, and we ask that you do so
          before starting any formal proceeding, giving us thirty days to try to resolve the matter
          informally.
        </p>
        <p>
          These Terms and any dispute arising out of or relating to them or to the Service are
          governed by the laws of {LEGAL.jurisdiction}, without regard to its conflict of laws
          rules, and the courts located in {LEGAL.jurisdiction} have exclusive jurisdiction. If you are a
          consumer, this does not deprive you of the protection of the mandatory laws of the
          country where you live, or of any right you have to bring proceedings in the courts of
          that country.
        </p>
      </>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to these terms',
    body: (
      <>
        <p>
          We may revise these Terms as the Service or the law changes. The date at the top of the
          page shows when they last changed. If a change is material, we will give you reasonable
          notice, for example by email or by a notice in the Service, before it takes effect. If
          you do not agree to the revised Terms, stop using the Service and delete your account;
          continuing to use the Service after the change takes effect means you accept
          it.
        </p>
      </>
    ),
  },
  {
    id: 'general',
    title: 'General',
    body: (
      <>
        <LegalList
          items={[
            <><strong className="font-semibold">Entire agreement.</strong> These Terms and the Privacy Policy are the whole agreement between you and us about the Service and replace any earlier understanding.</>,
            <><strong className="font-semibold">Severability.</strong> If a court finds part of these Terms unenforceable, that part is to be applied to the fullest extent permitted and the rest remains in effect.</>,
            <><strong className="font-semibold">No waiver.</strong> If we do not enforce a provision, we have not given up the right to enforce it later.</>,
            <><strong className="font-semibold">Assignment.</strong> You may not transfer your rights or obligations under these Terms without our written consent. We may transfer ours to a successor operator of the Service, and will tell you if we do.</>,
            <><strong className="font-semibold">No agency.</strong> These Terms do not create a partnership, employment or agency relationship between you and us.</>,
            <><strong className="font-semibold">Events beyond our control.</strong> We are not liable for failure or delay caused by events we cannot reasonably control, including failures of networks, hosting, providers or publishers.</>,
            <><strong className="font-semibold">Notices.</strong> We may give you notice by email to the address on your account or by a notice in the Service. Notices to us go to the address below.</>,
            <><strong className="font-semibold">Language.</strong> These Terms are written in English. If they are translated, the English version prevails to the extent the law allows.</>,
          ]}
        />
      </>
    ),
  },
  {
    id: 'contact',
    title: 'Contact',
    body: (
      <>
        <p>
          Questions about these Terms, and legal notices, can be sent to <LegalContact />.
        </p>
      </>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalDocument
      title="Terms and Conditions"
      lede="The agreement between you and a-RSS: what the service is, what you may do with it, and where its limits and ours are."
      sections={SECTIONS}
    />
  );
}
