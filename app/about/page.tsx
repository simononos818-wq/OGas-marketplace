import Link from 'next/link'

export const metadata = {
  title: 'About OGas — Nigeria’s LPG Marketplace & Compliance Layer',
  description:
    'OGAS MARKETPLACE LTD (CAC RC 10035700) operates OGas, a marketplace and compliance layer connecting LPG buyers with independent retailers across Nigeria.',
  alternates: { canonical: '/about' },
}

export default function AboutPage() {
  return (
    <main className="min-h-screen bg-gray-50 pb-24">
      <section className="bg-[#16305e] text-white px-4 py-10">
        <div className="max-w-2xl mx-auto">
          <p className="text-sm font-semibold uppercase tracking-wide text-[#2dd4c2]">
            About OGas
          </p>
          <h1 className="text-2xl font-bold mt-2 leading-snug">
            The marketplace and compliance layer for Nigeria&apos;s LPG retailers
          </h1>
          <p className="mt-3 text-[#c9d9e6] text-sm leading-relaxed">
            OGas connects independent LPG retailers and gas businesses with buyers.
            It brings seller discovery, live per-kilogram prices, digital orders,
            payment protection and weigh-on-scale transaction records into one marketplace.
          </p>
          <p className="mt-3 text-[#c9d9e6] text-sm leading-relaxed">
            Operating in Ughelli, Delta State today, expanding into Lagos.
          </p>
        </div>
      </section>

      <div className="max-w-2xl mx-auto px-4 -mt-6 space-y-4">
        <section className="bg-white rounded-2xl shadow-sm p-5">
          <h2 className="font-bold text-gray-900 text-lg">What we do</h2>
          <p className="mt-2 text-sm text-gray-700 leading-relaxed">
            Much of Nigeria&apos;s LPG retail market operates through independent shops
            with limited digital records. OGas is building the digital layer that helps
            buyers find sellers and gives retailers better tools to manage transactions,
            document delivered weight and build verifiable sales histories.
          </p>
          <ul className="mt-3 space-y-2 text-sm text-gray-700 list-disc pl-5">
            <li>Seller profiles and live per-kg pricing</li>
            <li>Digital orders and transaction records</li>
            <li>Escrow protection for eligible in-app payments, released after buyer confirmation</li>
            <li>Weigh-on-scale records for completed refills</li>
            <li>Seller tools designed to support stronger operating records and future access to finance</li>
          </ul>
        </section>

        <section className="bg-white rounded-2xl shadow-sm p-5">
          <h2 className="font-bold text-gray-900 text-lg">How it works</h2>
          <ol className="mt-3 space-y-3 text-sm text-gray-700">
            <li>
              <span className="font-semibold text-[#16305e]">1. Find a seller.</span>{' '}
              Buyers discover LPG retailers, compare available prices and review seller information.
            </li>
            <li>
              <span className="font-semibold text-[#16305e]">2. Place an order.</span>{' '}
              Buyers submit an order through OGas. Where in-app payment is available,
              payment is protected through the platform&apos;s escrow flow.
            </li>
            <li>
              <span className="font-semibold text-[#16305e]">3. Record the refill.</span>{' '}
              The delivered quantity is recorded from the scale and the buyer confirms
              fulfilment before an eligible escrow payment is released.
            </li>
          </ol>
        </section>

        <section className="bg-white rounded-2xl shadow-sm p-5">
          <h2 className="font-bold text-gray-900 text-lg">Company details</h2>
          <dl className="mt-3 space-y-2 text-sm text-gray-700">
            <div>
              <dt className="font-semibold">Legal company name</dt>
              <dd>OGAS MARKETPLACE LTD</dd>
            </div>
            <div>
              <dt className="font-semibold">Corporate Affairs Commission registration</dt>
              <dd>RC 10035700</dd>
            </div>
            <div>
              <dt className="font-semibold">Tax identification number</dt>
              <dd>2621018010448</dd>
            </div>
            <div>
              <dt className="font-semibold">Contact</dt>
              <dd>
                <a href="mailto:support@ogaslpgmarketplace.com" className="text-[#16305e] font-semibold">
                  support@ogaslpgmarketplace.com
                </a>
              </dd>
            </div>
          </dl>
        </section>

        <section className="bg-[#16305e] text-white rounded-2xl p-5 text-center">
          <p className="font-bold text-lg">Ready to buy or sell gas the smart way?</p>
          <Link
            href="/"
            className="inline-block mt-3 bg-white text-[#16305e] font-bold px-6 py-2.5 rounded-xl"
          >
            Open the marketplace
          </Link>
        </section>
      </div>
    </main>
  )
}
