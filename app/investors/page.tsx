import type { Metadata } from 'next';

const siteUrl = 'https://www.ogaslpgmarketplace.com';

export const metadata: Metadata = {
  title: 'Invest in OGas | Digital Infrastructure for LPG Retail in Africa',
  description:
    'Discover OGas, a Nigerian technology company building digital infrastructure for LPG supply, independent retailers and consumers.',
  alternates: { canonical: `${siteUrl}/investors` },
  openGraph: {
    title: 'Invest in OGas | Digital Infrastructure for LPG Retail',
    description:
      'OGas is connecting LPG suppliers, independent retailers and consumers through a technology-enabled marketplace and transaction infrastructure.',
    url: `${siteUrl}/investors`,
    siteName: 'OGas',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Invest in OGas',
    description:
      'Digital infrastructure for Nigeria’s LPG retail and supply chain.',
  },
};

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'OGas Marketplace Ltd',
  alternateName: 'OGas',
  url: siteUrl,
  description:
    'A Nigerian technology company building digital infrastructure for the LPG supply chain, independent retailers and consumers.',
  email: 'simon@ogaslpgmarketplace.com',
  address: {
    '@type': 'PostalAddress',
    addressCountry: 'NG',
  },
};

export default function InvestorsPage() {
  return (
    <main className="min-h-screen bg-white text-slate-950">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <section className="border-b border-slate-200 bg-slate-950 text-white">
        <div className="mx-auto max-w-6xl px-6 py-20 sm:py-28">
          <p className="mb-5 text-sm font-semibold uppercase tracking-[0.22em] text-emerald-400">
            OGas Marketplace Ltd · Nigeria
          </p>
          <h1 className="max-w-4xl text-4xl font-bold leading-tight tracking-tight sm:text-6xl">
            Building the digital infrastructure for Africa’s LPG supply chain.
          </h1>
          <p className="mt-7 max-w-2xl text-lg leading-8 text-slate-300">
            OGas connects gas plants and bulk suppliers, independent LPG
            retailers, and end customers through a technology-enabled
            marketplace designed to make energy retail more transparent,
            traceable and accessible.
          </p>
          <div className="mt-9 flex flex-wrap gap-4">
            <a
              href="mailto:simon@ogaslpgmarketplace.com?subject=OGas%20Investor%20Enquiry"
              className="rounded-lg bg-emerald-400 px-6 py-3 font-semibold text-slate-950 transition hover:bg-emerald-300"
            >
              Request the investor deck
            </a>
            <a
              href="https://www.ogaslpgmarketplace.com"
              className="rounded-lg border border-white/30 px-6 py-3 font-semibold text-white transition hover:bg-white/10"
            >
              Explore OGas
            </a>
          </div>
          <p className="mt-5 text-sm text-slate-400">
            For investors, strategic partners and LPG industry participants.
          </p>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-12 px-6 py-16 md:grid-cols-[1.1fr_0.9fr] md:py-24">
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-emerald-700">
            The opportunity
          </p>
          <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            A fragmented market needs connected infrastructure.
          </h2>
          <p className="mt-6 leading-8 text-slate-600">
            LPG is an essential household and commercial energy source.
            Yet many parts of the retail supply chain still depend on
            disconnected relationships, manual processes and limited
            transaction visibility. OGas is being built to connect those
            participants and make more of the supply chain digitally
            discoverable and accountable.
          </p>
          <p className="mt-4 leading-8 text-slate-600">
            Our ambition is not simply to list gas retailers. It is to build
            the digital rails through which supply can move from plants and
            bulk vendors to independent retailers and ultimately to
            customers.
          </p>
        </div>
        <div className="rounded-2xl bg-slate-50 p-8 ring-1 ring-slate-200">
          <h3 className="text-xl font-bold">The OGas supply network</h3>
          <ol className="mt-7 space-y-6">
            <li className="border-l-2 border-emerald-500 pl-5">
              <p className="font-semibold">01 · Plants and bulk suppliers</p>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Supply sources and vendors that make LPG available to the
                retail network.
              </p>
            </li>
            <li className="border-l-2 border-emerald-500 pl-5">
              <p className="font-semibold">02 · Independent retailers</p>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Retail businesses connected to supply partners and equipped
                to serve their local markets.
              </p>
            </li>
            <li className="border-l-2 border-emerald-500 pl-5">
              <p className="font-semibold">03 · End customers</p>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Customers who can discover retailers, compare available
                offers and place orders through OGas.
              </p>
            </li>
          </ol>
        </div>
      </section>

      <section className="bg-slate-50">
        <div className="mx-auto max-w-6xl px-6 py-16 md:py-24">
          <p className="text-sm font-semibold uppercase tracking-widest text-emerald-700">
            What we are building
          </p>
          <h2 className="mt-4 max-w-3xl text-3xl font-bold tracking-tight sm:text-4xl">
            Marketplace access, trust and transaction infrastructure.
          </h2>
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {[
              ['Digital discovery', 'Help customers find LPG retailers and available offers through one marketplace.'],
              ['Connected supply', 'Create a digital path linking bulk suppliers, vendors and independent retailers.'],
              ['Trust and verification', 'Build seller onboarding and verification workflows that support more reliable participation.'],
              ['Transaction records', 'Create structured records around orders, payments and measured fulfilment to improve visibility.'],
            ].map(([title, description]) => (
              <article key={title} className="rounded-xl bg-white p-7 ring-1 ring-slate-200">
                <h3 className="text-lg font-bold">{title}</h3>
                <p className="mt-3 leading-7 text-slate-600">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-16 md:py-24">
        <div className="grid gap-12 md:grid-cols-2">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-emerald-700">
              Our approach
            </p>
            <h2 className="mt-4 text-3xl font-bold tracking-tight">
              Build with the people who move the market.
            </h2>
            <p className="mt-5 leading-8 text-slate-600">
              OGas is focused on independent LPG retailers as a core customer
              group, while developing relationships across the upstream
              supply network. The product direction combines marketplace
              access with seller verification, digital order workflows and
              better transaction records.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-emerald-700">
              Responsible execution
            </p>
            <h2 className="mt-4 text-3xl font-bold tracking-tight">
              Trust must be earned, not claimed.
            </h2>
            <p className="mt-5 leading-8 text-slate-600">
              We distinguish active marketplace participants from sellers
              still undergoing verification. OGas does not present regulatory
              engagement as government approval or endorsement. Our priority
              is to build responsibly alongside applicable safety and
              regulatory requirements.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-emerald-950 text-white">
        <div className="mx-auto max-w-6xl px-6 py-16 text-center md:py-20">
          <p className="text-sm font-semibold uppercase tracking-widest text-emerald-300">
            Investment and partnerships
          </p>
          <h2 className="mx-auto mt-4 max-w-3xl text-3xl font-bold tracking-tight sm:text-4xl">
            Help build the infrastructure behind a more connected LPG market.
          </h2>
          <p className="mx-auto mt-5 max-w-2xl leading-8 text-emerald-100/80">
            We welcome conversations with early-stage investors, strategic
            LPG suppliers, technology partners and institutions interested
            in the future of energy retail in Nigeria and across Africa.
          </p>
          <a
            href="mailto:simon@ogaslpgmarketplace.com?subject=OGas%20Investor%20Enquiry"
            className="mt-8 inline-flex rounded-lg bg-white px-6 py-3 font-semibold text-emerald-950 transition hover:bg-emerald-50"
          >
            Contact the founder
          </a>
          <p className="mt-5 text-sm text-emerald-100/70">
            OGas Marketplace Ltd · Nigeria · ogaslpgmarketplace.com
          </p>
        </div>
      </section>
    </main>
  );
}
