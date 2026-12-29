-- ============================================================
-- DATA: product logos
-- ============================================================
-- Sets products_services.logo_url for the 29 products in the register on
-- 29 Dec 2026. The files are served by HQ from apps/web/public/logos, so
-- they do not depend on each vendor's site staying where it is. Each is the
-- company's own mark: its GitHub organisation picture, its website header
-- or (Ledger, Trezor) the MIT-licensed @web3icons/core set.
--
-- Only a product with no logo yet is changed, so a logo someone has set by
-- hand in HQ stays as it is, and this is safe to run twice.

update products_services p
set logo_url = v.logo_url,
    updated_at = now()
from (values
  ('bitaroo', 'https://hq.btreasury.com.au/logos/bitaroo.png'),
  ('bitbox', 'https://hq.btreasury.com.au/logos/bitbox.png'),
  ('bitcoin-core', 'https://hq.btreasury.com.au/logos/bitcoin-core.png'),
  ('bitpay', 'https://hq.btreasury.com.au/logos/bitpay.png'),
  ('blockstream-jade', 'https://hq.btreasury.com.au/logos/blockstream-jade.png'),
  ('blockstream-wallet-green-app', 'https://hq.btreasury.com.au/logos/blockstream-wallet-green-app.png'),
  ('bluewallet', 'https://hq.btreasury.com.au/logos/bluewallet.png'),
  ('btcpay-server', 'https://hq.btreasury.com.au/logos/btcpay-server.png'),
  ('coinjar', 'https://hq.btreasury.com.au/logos/coinjar.png'),
  ('coinspot', 'https://hq.btreasury.com.au/logos/coinspot.png'),
  ('cointree', 'https://hq.btreasury.com.au/logos/cointree.png'),
  ('cold-card-q', 'https://hq.btreasury.com.au/logos/cold-card-q.png'),
  ('coldcard', 'https://hq.btreasury.com.au/logos/coldcard.png'),
  ('independent-reserve', 'https://hq.btreasury.com.au/logos/independent-reserve.png'),
  ('keystone', 'https://hq.btreasury.com.au/logos/keystone.png'),
  ('ledger-hardware-wallet', 'https://hq.btreasury.com.au/logos/ledger-hardware-wallet.svg'),
  ('liana', 'https://hq.btreasury.com.au/logos/liana.png'),
  ('living-room-of-satoshi', 'https://hq.btreasury.com.au/logos/living-room-of-satoshi.png'),
  ('muun', 'https://hq.btreasury.com.au/logos/muun.png'),
  ('ngrave-zero', 'https://hq.btreasury.com.au/logos/ngrave-zero.png'),
  ('nunchuk', 'https://hq.btreasury.com.au/logos/nunchuk.png'),
  ('onramp-custody', 'https://hq.btreasury.com.au/logos/onramp-custody.png'),
  ('opennode', 'https://hq.btreasury.com.au/logos/opennode.png'),
  ('passport-prime', 'https://hq.btreasury.com.au/logos/passport-prime.png'),
  ('phoenix-wallet', 'https://hq.btreasury.com.au/logos/phoenix-wallet.png'),
  ('sparrow-wallet', 'https://hq.btreasury.com.au/logos/sparrow-wallet.png'),
  ('swyftx', 'https://hq.btreasury.com.au/logos/swyftx.png'),
  ('trezor-hardware-wallet', 'https://hq.btreasury.com.au/logos/trezor-hardware-wallet.svg'),
  ('wallet-of-satoshi', 'https://hq.btreasury.com.au/logos/wallet-of-satoshi.png')
) as v(slug, logo_url)
where p.slug = v.slug
  and p.logo_url is null;
