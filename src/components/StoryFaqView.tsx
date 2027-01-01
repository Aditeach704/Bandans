import { BRAND_INFO, FAQ_ITEMS } from '../data/seedCatalog';

const STORY_IMG = '/src/assets/images/editorial_craft_sticks_1798201653505.jpg';

export function StoryView({ onExplore }: { onExplore: () => void }) {
  return (
    <div className="mx-auto max-w-5xl px-6 py-16 md:py-24 space-y-16">
      <div className="grid items-stretch gap-12 lg:grid-cols-12">
        <div className="flex flex-col justify-center space-y-6 lg:col-span-6 animate-hero-reveal">
          <div className="text-xs tracking-[0.08em] text-[#d9b875]">
            Our Heritage · Since {BRAND_INFO.founded}
          </div>
          <h1
            className="font-display text-4xl md:text-5xl font-medium leading-[1.06] text-[#fff7ec]"
            style={{ textWrap: 'balance' }}
          >
            A tradition of fragrance since {BRAND_INFO.founded}
          </h1>
          <p className="text-base leading-relaxed text-[#d3c1c3]">
            {BRAND_INFO.name} was founded by {BRAND_INFO.founder} in {BRAND_INFO.founded}. Rooted in{' '}
            {BRAND_INFO.region}, our catalogue celebrates everyday rituals, quiet morning prayers,
            and the comforting aroma of pure dhuno and incense shared across generations.
          </p>
          <p className="text-sm leading-relaxed text-[#bfa9ad]">
            From compact everyday packs like White Pack and Pujaarchana to family favorites like
            Sukh Samriddhi and classic Pink Pack, every blend is selected to bring warmth and
            devotion into the home without unnecessary clutter or inflated pricing.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onExplore}
              className="gold-button rounded-sm px-6 py-3 text-xs font-semibold tracking-wide cursor-pointer"
            >
              Browse our catalogue
            </button>
          </div>
        </div>
        <div className="lg:col-span-6 animate-modal-pop" style={{ animationDelay: '90ms' }}>
          <div className="group h-full min-h-[300px] overflow-hidden rounded-sm border border-[#d9b875]/22">
            <img
              src={STORY_IMG}
              alt="Hand-rolled agarbatti sticks beside raw sandalwood chips and star anise"
              decoding="async"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
            />
          </div>
        </div>
      </div>

      <div className="grid gap-8 border-t border-[#d9b875]/18 pt-12 md:grid-cols-3">
        {[
          {
            title: '01. Everyday Devotion',
            body: 'Accessible packs starting from ₹5 so daily morning and evening arati stays effortless.',
          },
          {
            title: '02. Honest Catalogue',
            body: 'Direct prices in Indian Rupees (plus special USP pricing for registered Dukan shopkeepers), Cash on Delivery, free shipping on every order, and an optional delivery tip up to ₹50.',
          },
          {
            title: '03. Ready for Real Photos',
            body: 'Store owners can upload or replace real product pictures anytime directly inside Manage.',
          },
        ].map((item, idx) => (
          <div
            key={item.title}
            style={{ animationDelay: `${idx * 70}ms` }}
            className="space-y-2.5 animate-card-enter"
          >
            <h2 className="font-display text-2xl font-medium text-[#e6cb91]">{item.title}</h2>
            <p className="text-sm leading-relaxed text-[#c9b7ba]">{item.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FaqView({
  onTrackOrder,
  onOpenManage,
}: {
  onTrackOrder: () => void;
  onOpenManage: () => void;
}) {
  return (
    <div className="mx-auto max-w-4xl px-6 py-16 md:py-24 space-y-12">
      <div className="space-y-3 animate-hero-reveal">
        <div className="text-xs tracking-[0.08em] text-[#d9b875]">
          Help & Contact
        </div>
        <h1 className="font-display text-4xl md:text-5xl font-medium text-[#fff7ec]">
          Answers before you order
        </h1>
        <p className="max-w-2xl text-base text-[#c9b7ba]">
          Clear information on placing Cash on Delivery orders, shipping fees, tracking, and
          uploading product pictures.
        </p>
      </div>

      <div className="divide-y divide-[#d9b875]/18 border-y border-[#d9b875]/18">
        {FAQ_ITEMS.map((item) => (
          <details key={item.q} className="group py-5">
            <summary className="flex cursor-pointer items-center justify-between gap-4 font-display text-2xl font-medium text-[#fff7ec] list-none">
              <span>{item.q}</span>
              <span className="text-lg text-[#d9b875] transition-transform duration-200 group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#cab8bb] group-open:animate-rise-in">{item.a}</p>
          </details>
        ))}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="surface-card rounded-sm p-6 space-y-2">
          <h2 className="font-display text-2xl text-[#fff7ec]">Order support</h2>
          <p className="text-sm text-[#c4b2b5]">
            Have your order ID (starting with BND-) ready to check delivery status or address
            details.
          </p>
          <button
            type="button"
            onClick={onTrackOrder}
            className="pt-2 text-sm text-[#e6cb91] underline underline-offset-4 hover:text-[#fff7ec] cursor-pointer"
          >
            Track an order
          </button>
        </div>

        <div className="surface-card rounded-sm p-6 space-y-2">
          <h2 className="font-display text-2xl text-[#fff7ec]">Store & product photos</h2>
          <p className="text-sm text-[#c4b2b5]">
            Upload real images for any agarbatti, dhoop, dhuno, or puja item in seconds.
          </p>
          <button
            type="button"
            onClick={onOpenManage}
            className="pt-2 text-sm text-[#e6cb91] underline underline-offset-4 hover:text-[#fff7ec] cursor-pointer"
          >
            Open Admin Panel
          </button>
        </div>
      </div>
    </div>
  );
}
