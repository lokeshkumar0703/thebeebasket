import { useState } from 'react';
import type { Product } from '../catalog';
import BeeHero from './BeeHero';
import CatalogNotice from './CatalogNotice';
import NotesFromTheHive from './NotesFromTheHive';
import ShopGrid, { preferredPack, type GridProps } from './ShopGrid';
import './HomePage.css';

type HomeProps = Pick<GridProps, 'cart' | 'onAdd' | 'openBasket'> & {
  products: Product[];
  selected: Record<string, string>;
  choosePack: (id: string, pack: string) => void;
  browse: (category?: string) => void;
  apiBaseUrl: string;
  onNotice: (message: string) => void;
  catalogUnavailable: boolean;
  purchaseBlocked: boolean;
  catalogRetrying: boolean;
  onRetryCatalog: () => void;
  sampleMode: boolean;
};

const photos = [
  {
    id: '13230080',
    alt: 'Honeybees on a honeycomb frame',
    credit: 'Rahib Yaqubov',
    slug: 'honeybees-working-across-a-honeycomb-in-a-sunny-outdoor-apiary',
  },
  {
    id: '4247129',
    alt: 'Beekeeper inspecting a honeycomb frame',
    credit: 'Dmytro Glazunov',
    slug: 'beekeeper-holding-a-swarm-of-honey-bees-in-a-hive-frame',
  },
  {
    id: '4480158',
    alt: 'Glass jar of honey with a wooden dipper',
    credit: 'Nothing Ahead',
    slug: 'jar-of-honey',
  },
];

function StoryPhotos() {
  const [failed, setFailed] = useState<string[]>([]);
  const visible = photos.filter((photo) => !failed.includes(photo.id));
  if (!visible.length)
    return (
      <img className="home-fallback" src="/images/hero-opening.webp" alt="A bee on a honeycomb" />
    );
  return (
    <div className="home-photos">
      {visible.map(({ id, alt, credit, slug }, index) => (
        <figure key={id}>
          <img
            loading="lazy"
            decoding="async"
            src={`https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${id === '13230080' ? 900 : 700}`}
            alt={alt}
            onError={() => setFailed((ids) => [...ids, id])}
          />
          <figcaption>
            <a
              target="_blank"
              rel="noreferrer"
              href={`https://www.pexels.com/photo/${slug}-${id}/`}
            >
              {index === 0 ? 'Illustration · ' : ''}
              {credit} · Pexels
            </a>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

export default function HomePage({
  products,
  cart,
  selected,
  onAdd,
  openBasket,
  choosePack,
  browse,
  apiBaseUrl,
  onNotice,
  catalogUnavailable,
  purchaseBlocked,
  catalogRetrying,
  onRetryCatalog,
  sampleMode,
}: HomeProps) {
  const results = products
    .filter((product) => product.variants.length)
    .map((product) => ({
      product,
      variants: product.variants,
      pack: preferredPack(product.variants, selected[product.id]),
    }));
  return (
    <main className="home-page">
      {catalogUnavailable && (
        <CatalogNotice
          variant="bar"
          retrying={catalogRetrying}
          onRetry={onRetryCatalog}
          sampleMode={sampleMode}
        />
      )}
      <BeeHero onShop={() => browse()} />
      <div className="page-shell co-page home-content">
        <section id="categories" aria-labelledby="collection-title">
          <div className="home-heading">
            <div>
              <p className="co-eyebrow">THE HONEY COLLECTION</p>
              <h2 id="collection-title">
                Shop by <em>variety</em>
              </h2>
            </div>
            <a className="home-link" href="#/shop" onClick={() => browse()}>
              View all honey{' '}
              <span className="material-icons" aria-hidden="true">
                arrow_forward
              </span>
            </a>
          </div>
          {catalogUnavailable && (
            <CatalogNotice
              retrying={catalogRetrying}
              onRetry={onRetryCatalog}
              sampleMode={sampleMode}
            />
          )}
          {results.length ? (
            <ShopGrid
              results={results}
              cart={cart}
              heading="h3"
              purchaseBlocked={purchaseBlocked}
              choosePack={(input, id) => choosePack(id, input.value)}
              onAdd={onAdd}
              openBasket={openBasket}
            />
          ) : (
            <p className="home-description">
              No honey is available right now.{' '}
              <a className="home-link" href="#/contact">
                Contact us about restocks
              </a>
            </p>
          )}
        </section>

        <section className="home-guide" aria-label="Shopping guide">
          <a href="#categories">
            <span className="material-icons" aria-hidden="true">
              inventory_2
            </span>
            <div>
              <strong>Pick a pack</strong>
              <p>Compare 250 g, 500 g and 1 kg jars.</p>
            </div>
          </a>
          <button onClick={openBasket}>
            <span className="material-icons" aria-hidden="true">
              shopping_bag
            </span>
            <span>
              <strong>Review your basket</strong>
              <span>Adjust quantities before checkout.</span>
            </span>
          </button>
          <a href="#faq">
            <span className="material-icons" aria-hidden="true">
              local_shipping
            </span>
            <div>
              <strong>Delivery across India</strong>
              <p>Orders ship from Madurai.</p>
            </div>
          </a>
        </section>

        <section className="home-story" id="story" aria-labelledby="story-title">
          <StoryPhotos />
          <div>
            <p className="co-eyebrow">OUR STORY</p>
            <h2 id="story-title">
              Rooted in <em>Madurai</em>
            </h2>
            <p className="home-description">
              Our honey comes from local beekeeper partners around Madurai, Tamil Nadu. The flowers
              in bloom and the time of harvest can change the colour and flavour of each batch.
            </p>
            <p className="home-description">
              Curious about a particular jar? Ask us about its source, harvest or available batch
              records.
            </p>
            <a className="home-link" href="#/contact">
              Talk to us{' '}
              <span className="material-icons" aria-hidden="true">
                arrow_forward
              </span>
            </a>
          </div>
        </section>

        <section id="faq" className="home-faq co-card" aria-labelledby="questions-title">
          <div>
            <p className="co-eyebrow">GOOD TO KNOW</p>
            <h2 id="questions-title">
              Quick <em>answers</em>
            </h2>
          </div>
          <div>
            <details>
              <summary>Which honey varieties can I order?</summary>
              <p>Choose a variety to see available packs and prices.</p>
              <div className="home-varieties">
                {products.map((p) => (
                  <a key={p.id} href="#/shop" onClick={() => browse(p.id)}>
                    {p.name}
                  </a>
                ))}
              </div>
            </details>
            <details>
              <summary>How do I choose a jar size?</summary>
              <p>
                Select a size on a honey card to see its price and stock. You can change the number
                of jars in your basket before checkout.
              </p>
            </details>
            <details>
              <summary>Where do you deliver?</summary>
              <p>
                We ship from Madurai to addresses across India. We confirm delivery charges and
                tracking details before dispatch. For international enquiries,{' '}
                <a href="#/contact">contact us</a>.
              </p>
            </details>
            <details>
              <summary>How can I check the quality of a batch?</summary>
              <p>
                We share batch-specific test results when verified documentation is available.{' '}
                <a href="#/contact">Ask about your batch</a> and include the details from your jar’s
                label.
              </p>
            </details>
          </div>
        </section>
      </div>
      <NotesFromTheHive apiBaseUrl={apiBaseUrl} onNotice={onNotice} />
    </main>
  );
}
