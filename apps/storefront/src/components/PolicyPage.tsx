import { useEffect, useMemo, useState } from 'react';
import privacyPolicyMarkdown from '../content/privacy-policy.md?raw';

type PolicyBlock = { kind: 'paragraph' | 'list' | 'subheading'; id?: string; text: string[] };
type PolicySection = { id: string; title: string; blocks: PolicyBlock[] };
type PolicyDocument = { title: string; intro: string; updated?: string; overview?: PolicyBlock[]; sections?: PolicySection[]; placeholders?: { title: string; prompt: string }[] };

const contactDetails = 'TheBeeBasket · R.S. GLOBAL ENTERPRISES · 371/13 Siva Nagar, Ramasamy Nagar, Tiruppalai, Madurai - 625014, Tamil Nadu, India · hello.thebeebasket@gmail.com · +91 93456 89559';

const draftPolicies: Record<string, PolicyDocument> = {
  terms: {
    title: 'Terms & Conditions',
    intro: '',
    overview: [{ kind: 'paragraph', text: ['Welcome to **TheBeeBasket**, a brand of **R.S. GLOBAL ENTERPRISES**. By accessing or purchasing from our website, you agree to the following Terms & Conditions. Please read them carefully.'] }],
    updated: 'December 12, 2026',
    sections: [
      { id: 'general', title: '1. General', blocks: [{ kind: 'paragraph', text: ['TheBeeBasket is operated by R.S. GLOBAL ENTERPRISES. These terms apply to all visitors and customers using our website.'] }] },
      { id: 'eligibility', title: '2. Eligibility', blocks: [{ kind: 'paragraph', text: ['You must be at least 18 years old to place an order. Minors may use the website only with the involvement and supervision of a parent or legal guardian, where permitted by law.'] }] },
      { id: 'products-orders', title: '3. Products & Orders', blocks: [
        { kind: 'paragraph', text: ['We aim to display accurate product descriptions, images, prices and availability. As honey is a natural product, its colour, texture, aroma and taste may vary between batches.'] },
        { kind: 'paragraph', text: ['We reserve the right to limit quantities, update product information or cancel orders where necessary, subject to applicable law.'] },
      ] },
      { id: 'pricing-payments', title: '4. Pricing & Payments', blocks: [
        { kind: 'paragraph', text: ['All prices are displayed in Indian Rupees (INR). Applicable taxes and delivery charges will be shown during checkout, where relevant.'] },
        { kind: 'paragraph', text: ['Orders must be paid through the payment methods available on our website. An order is confirmed only after successful payment or confirmation through an available payment method.'] },
      ] },
      { id: 'shipping-delivery', title: '5. Shipping & Delivery', blocks: [
        { kind: 'paragraph', text: ['Orders are delivered to the address provided during checkout. Delivery timelines are estimates and may vary due to courier delays, weather or other circumstances beyond our control.'] },
        { kind: 'paragraph', text: ['Customers are responsible for providing accurate contact and delivery details.'] },
      ] },
      { id: 'returns-replacements', title: '6. Returns & Replacements', blocks: [
        { kind: 'paragraph', text: ['TheBeeBasket offers free replacement for eligible products damaged during transit, subject to verification and the conditions in our **Return & Replacement Policy**.'] },
        { kind: 'paragraph', text: ['We do not offer cash, bank or UPI refunds as part of our voluntary replacement policy. This does not limit any rights or remedies available to customers under applicable law.'] },
        { kind: 'paragraph', text: ['Please review our Return & Replacement Policy before placing an order.'] },
      ] },
      { id: 'product-disclaimer-liability', title: '7. Product Disclaimer & Liability', blocks: [
        { kind: 'paragraph', text: ['Please read product labels and storage instructions before use. Honey should not be given to infants below 12 months of age.'] },
        { kind: 'paragraph', text: ['Our products are food products and are not intended to diagnose, treat or cure any medical condition.'] },
        { kind: 'paragraph', text: ['Nothing in these terms excludes liability or consumer rights that cannot legally be excluded under applicable law.'] },
      ] },
      { id: 'website-use-intellectual-property', title: '8. Website Use & Intellectual Property', blocks: [
        { kind: 'paragraph', text: ['You agree not to misuse our website, interfere with its operation or provide false information.'] },
        { kind: 'paragraph', text: ['Website content, including text, images, logos and designs, belongs to or is licensed to R.S. GLOBAL ENTERPRISES and may not be used without permission.'] },
      ] },
      { id: 'changes-to-terms', title: '9. Changes to These Terms', blocks: [{ kind: 'paragraph', text: ['We may update these Terms & Conditions when necessary. Changes will be published on this page with the revised update date.'] }] },
      { id: 'governing-law', title: '10. Governing Law', blocks: [{ kind: 'paragraph', text: ['These terms are governed by the laws of India. Subject to applicable consumer protection laws, disputes will be handled by the competent courts in Madurai, Tamil Nadu.'] }] },
      { id: 'contact-us', title: '11. Contact Us', blocks: [
        { kind: 'paragraph', text: ['For questions or assistance, contact us:'] },
        { kind: 'paragraph', text: ['**R.S. GLOBAL ENTERPRISES (TheBeeBasket)**'] },
        { kind: 'paragraph', text: ['371/13 Siva Nagar, Ramasamy Nagar, Tiruppalai, Madurai – 625014, Tamil Nadu, India.'] },
        { kind: 'list', text: ['**Phone / WhatsApp:** +91 93456 89559', '**Email:** hello.thebeebasket@gmail.com', '**GSTIN:** 33PPUPS3964F1ZX', '**Website:** [https://thebeebasket.in](https://thebeebasket.in)'] },
        { kind: 'paragraph', text: ['*TheBeeBasket – From the Hive to Your Home.*'] },
      ] },
    ],
  },
  'refund-policy': {
    title: 'Return & Replacement Policy',
    intro: '',
    updated: 'December 12, 2026',
    overview: [
      { kind: 'paragraph', text: ['At **TheBeeBasket**, a brand of R.S. GLOBAL ENTERPRISES, we take care to pack and deliver our honey products safely. If your order arrives damaged during transit, we offer a free replacement under the conditions outlined below.'] },
    ],
    sections: [
      { id: 'replacement-eligibility', title: '1. Replacement Eligibility', blocks: [
        { kind: 'paragraph', text: ['You may request a free replacement if:'] },
        { kind: 'list', text: ['A bottle or jar arrives leaking.', 'A bottle or jar arrives broken or cracked.', 'The product seal is broken or tampered with upon delivery.', 'The product packaging is visibly damaged upon arrival.'] },
        { kind: 'paragraph', text: ['Approved claims are eligible for replacement of the same product in the same quantity.'] },
      ] },
      { id: 'non-eligible-cases', title: '2. Non-Eligible Cases', blocks: [
        { kind: 'paragraph', text: ['We do not offer voluntary returns, exchanges, or cash refunds for:'] },
        { kind: 'list', text: ['Change of mind or taste preference.', 'Incorrect orders placed by customers.', 'Requests to exchange for a different product.', 'Reasons unrelated to damage during transit.'] },
        { kind: 'paragraph', text: ['These conditions are subject to any mandatory rights or remedies available under applicable consumer protection laws.'] },
      ] },
      { id: 'how-to-request-a-replacement', title: '3. How to Request a Replacement', blocks: [
        { kind: 'list', text: ['Report the damage within **48 hours of delivery**.', 'Record an unboxing video showing the sealed parcel being opened, including the courier label and damaged product.', 'Take clear photographs of the damaged product, packaging, and courier label.', 'Send the video, photographs, and order number to us through WhatsApp or email.'] },
        { kind: 'paragraph', text: ['Claims without sufficient video or photographic evidence may be difficult to verify and may be declined, subject to applicable law.'] },
      ] },
      { id: 'replacement-process', title: '4. Replacement Process', blocks: [
        { kind: 'list', text: ['We will review your claim and aim to respond within **2 working days**.', 'Once approved, we will arrange a replacement of the same product and quantity at no additional cost.', 'Approved replacements will generally be dispatched within **3–5 working days**.', 'Tracking details will be shared once the replacement is dispatched.', 'If the product is temporarily unavailable, we will inform you about the expected availability and dispatch.'] },
      ] },
      { id: 'damaged-products', title: '5. Damaged Products', blocks: [
        { kind: 'paragraph', text: ['You do not need to return the damaged product unless we specifically request it. Please retain the damaged item and its packaging until your claim has been reviewed and the replacement has been arranged.'] },
      ] },
      { id: 'refund-policy', title: '6. Refund Policy', blocks: [
        { kind: 'paragraph', text: ['We follow a replacement-only policy for eligible transit damage claims. We do not offer voluntary cash, bank, or UPI refunds or exchanges for different products.'] },
        { kind: 'paragraph', text: ['Nothing in this policy limits any rights or remedies available to customers under applicable consumer protection laws.'] },
      ] },
      { id: 'contact-us', title: '7. Contact Us', blocks: [
        { kind: 'paragraph', text: ['For replacement requests or assistance, please contact us:'] },
        { kind: 'paragraph', text: ['**TheBeeBasket**'] },
        { kind: 'paragraph', text: ['Brand owned and marketed by **R.S. GLOBAL ENTERPRISES**'] },
        { kind: 'list', text: ['**Address:** 371/13, Siva Nagar, Ramasamy Nagar, Tiruppalai, Madurai – 625014, Tamil Nadu, India.', '**Phone / WhatsApp:** +91 93456 89559', '**Email:** hello.thebeebasket@gmail.com', '**Website:** [https://thebeebasket.in](https://thebeebasket.in)', '**GSTIN:** 33PPUPS3964F1ZX'] },
        { kind: 'paragraph', text: ['*Thank you for choosing TheBeeBasket. We appreciate your trust and are committed to delivering quality honey products to your home.*'] },
        { kind: 'paragraph', text: ['**TheBeeBasket – From the Hive to Your Home.**'] },
      ] },
    ],
  },
};

function slugify(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function parsePrivacyPolicy(markdown: string) {
  const sections: PolicySection[] = [];
  const intro: PolicyBlock[] = [];
  let current: PolicySection | undefined;
  const counts = new Map<string, number>();
  const uniqueId = (title: string) => {
    const slug = slugify(title);
    const count = counts.get(slug) ?? 0;
    counts.set(slug, count + 1);
    return count ? `${slug}-${count + 1}` : slug;
  };

  markdown.replace(/\r/g, '').trim().split(/\n\s*\n/).forEach((rawBlock) => {
    const block = rawBlock.trim();
    if (/^#\s+/.test(block) || /^\*\*Last updated:\s*[^*]+\*\*$/.test(block)) return;
    const heading = block.match(/^(#{2,3})\s+(.+)$/);
    if (heading?.[1] === '##') {
      current = { id: uniqueId(heading[2]), title: heading[2], blocks: [] };
      sections.push(current);
      return;
    }
    if (heading?.[1] === '###') {
      const item: PolicyBlock = { kind: 'subheading', id: uniqueId(heading[2]), text: [heading[2]] };
      (current?.blocks ?? intro).push(item);
      return;
    }
    const lines = block.split('\n');
    const item: PolicyBlock = lines.every((line) => /^-\s+/.test(line))
      ? { kind: 'list', text: lines.map((line) => line.replace(/^-\s+/, '')) }
      : { kind: 'paragraph', text: [lines.join(' ')] };
    (current?.blocks ?? intro).push(item);
  });

  const updated = markdown.match(/\*\*Last updated:\s*([^*]+)\*\*/)?.[1]?.trim();
  return { intro, sections, updated };
}

function renderInline(text: string, keyPrefix: string) {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={`${keyPrefix}-${index}`}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('*') && part.endsWith('*')) return <em key={`${keyPrefix}-${index}`}>{part.slice(1, -1)}</em>;
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (link) {
      const href = link[2].replace('mailto\\:', 'mailto:');
      if (/^https:\/\//.test(href) || /^mailto:/.test(href)) return <a key={`${keyPrefix}-${index}`} href={href}>{link[1]}</a>;
    }
    return part;
  });
}

function renderBlocks(blocks: PolicyBlock[], keyPrefix: string) {
  return blocks.map((block, index) => {
    const key = `${keyPrefix}-${index}`;
    if (block.kind === 'subheading') return <h3 id={block.id} key={key}>{block.text[0]}</h3>;
    if (block.kind === 'list') return <ul key={key}>{block.text.map((item, itemIndex) => <li key={`${key}-${itemIndex}`}>{renderInline(item, `${key}-${itemIndex}`)}</li>)}</ul>;
    return <p key={key}>{renderInline(block.text[0], key)}</p>;
  });
}

export default function PolicyPage({ route }: { route: string }) {
  const privacy = useMemo(() => parsePrivacyPolicy(privacyPolicyMarkdown), []);
  const policyDocument: PolicyDocument | undefined = route === 'privacy-policy'
    ? { title: 'Privacy Policy', intro: 'This policy explains what personal information we collect when you use our website and how we handle it.', updated: privacy.updated, sections: privacy.sections }
    : draftPolicies[route];
  const [activeSection, setActiveSection] = useState('');
  const [tocOpen, setTocOpen] = useState(false);
  const sections = policyDocument?.sections ?? [];
  const headings = useMemo(() => [
    ...(policyDocument?.overview ? [{ id: `${slugify(route)}-introduction`, title: 'Introduction', level: 2 }] : []),
    ...(sections.length ? sections.flatMap((section) => [
      { id: section.id, title: section.title, level: 2 },
      ...section.blocks.filter((block) => block.kind === 'subheading').map((block) => ({ id: block.id ?? '', title: block.text[0], level: 3 })),
    ]) : (policyDocument?.placeholders ?? []).map((section) => ({ id: slugify(section.title), title: section.title, level: 2 }))),
  ], [sections, route]);

  useEffect(() => {
    if (!headings.length || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]?.target.id) setActiveSection(visible[0].target.id);
    }, { rootMargin: '-12% 0px -72% 0px', threshold: 0 });
    headings.forEach(({ id }) => {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    });
    return () => observer.disconnect();
  }, [headings]);

  if (!policyDocument) return null;
  const isPrivacy = route === 'privacy-policy';
  const tocItems = headings.length ? headings : (policyDocument.placeholders ?? []).map((section) => ({ id: slugify(section.title), title: section.title, level: 2 }));
  const selectSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setActiveSection(id);
    setTocOpen(false);
  };

  return <main className="page-shell policy-page">
    <div className="policy-breadcrumb" aria-label="Breadcrumb"><a href="#top">Home</a><span aria-hidden="true">/</span><a href="#footer">Policies</a><span aria-hidden="true">/</span><span aria-current="page">{policyDocument.title}</span></div>
    <header className="policy-hero">
      <p className="eyebrow">THE BEE BASKET · MADURAI</p>
      <h1 className="page-title">{policyDocument.title}</h1>
      {!isPrivacy && policyDocument.intro && <p className="policy-intro">{renderInline(policyDocument.intro, 'policy-intro')}</p>}
      {policyDocument.updated && <p className="policy-updated"><span className="material-icons" aria-hidden="true">schedule</span>Last updated: {policyDocument.updated}</p>}
      {route !== 'privacy-policy' && route !== 'terms' && <p className="policy-draft-note"><span className="material-icons" aria-hidden="true">edit_note</span>Draft outline · confirm details before publication</p>}
    </header>

    <div className="policy-layout">
      <aside className="policy-sidebar">
        <button className="policy-toc-toggle" type="button" aria-expanded={tocOpen} aria-controls="policy-toc" onClick={() => setTocOpen((open) => !open)}>
          <span>On this page</span><span className="material-icons" aria-hidden="true">{tocOpen ? 'remove' : 'add'}</span>
        </button>
        <nav id="policy-toc" className={`policy-toc${tocOpen ? ' is-open' : ''}`} aria-label="Table of contents">
          <p>ON THIS PAGE</p>
          {tocItems.map((item) => <a className={`${item.level === 3 ? 'is-nested' : ''}${activeSection === item.id ? ' is-active' : ''}`} href={`#${item.id}`} aria-current={activeSection === item.id ? 'location' : undefined} key={item.id} onClick={(event) => { event.preventDefault(); selectSection(item.id); }}>{item.title}</a>)}
        </nav>
      </aside>

      <article className="policy-article">
        {isPrivacy && privacy.intro.length > 0 && <section className="policy-overview">{renderBlocks(privacy.intro, 'privacy-intro')}</section>}
        {policyDocument.overview && <section className="policy-content-section" id={`${slugify(route)}-introduction`}><h2>Introduction</h2>{renderBlocks(policyDocument.overview, `${slugify(route)}-introduction`)}</section>}
        {sections.map((section) => <section className="policy-content-section" id={section.id} key={section.id}>
          <h2>{section.title}</h2>
          {renderBlocks(section.blocks, section.id)}
        </section>)}
        {(policyDocument.placeholders ?? []).map((section) => <section className="policy-content-section" id={slugify(section.title)} key={section.title}>
          <h2>{section.title}</h2>
          <p><strong>{section.title === 'Contact Information' ? 'Contact details' : 'To confirm before publication'}</strong></p>
          <p>{section.prompt}</p>
        </section>)}

        <section className="policy-contact-card" id="policy-contact">
          <span className="policy-section-mark material-icons" aria-hidden="true">mail_outline</span>
          <div><p className="eyebrow">WE’RE HERE TO HELP</p><h2>Questions about this policy?</h2><p>Contact TheBeeBasket and our team will help direct your question.</p><a href="mailto:hello.thebeebasket@gmail.com">hello.thebeebasket@gmail.com <span className="material-icons" aria-hidden="true">north_east</span></a></div>
        </section>
      </article>
    </div>

    <section className="policy-related" aria-labelledby="policy-related-heading">
      <div><p className="eyebrow">MORE TO EXPLORE</p><h2 id="policy-related-heading">Related policies</h2></div>
      <nav aria-label="Related policies">{Object.entries({ 'privacy-policy': 'Privacy Policy', terms: 'Terms & Conditions', 'refund-policy': 'Return & Replacement Policy' }).filter(([key]) => key !== route).map(([key, title]) => <a href={`#/${key}`} key={key}>{title}<span className="material-icons" aria-hidden="true">arrow_outward</span></a>)}</nav>
    </section>
    <a className="policy-back-top" href="#top"><span className="material-icons" aria-hidden="true">north</span>Back to top</a>
  </main>;
}
