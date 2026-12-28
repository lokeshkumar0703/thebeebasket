import { Cloudinary } from '@cloudinary/url-gen';
import { fit } from '@cloudinary/url-gen/actions/resize';

const cloudinary = new Cloudinary({ cloud: { cloudName: 'fvrwtsdd' } });
const publicIds: Record<string, Record<string, string>> = {
  'multifloral-honey': { '250g': '1797075196566', '500g': '1797075203428', '1kg': 'IMG_20261212_170041' },
  'hill-honey': { '250g': '1797076034780', '500g': '1797075345230', '1kg': 'IMG_20261212_165726' },
  'kombu-honey': { '250g': '1797076179234', '500g': '1797076187466', '1kg': 'IMG_20261212_165715' },
  'raw-honey': { '250g': '1797075298216', '500g': '1797075263277', '1kg': 'IMG_20261212_170026' },
};

export function productImage(id: string, packSize: string, width: number) {
  const publicId = publicIds[id]?.[packSize];
  return publicId
    ? cloudinary.image(publicId).format('auto').quality('auto').resize(fit().width(width))
    : undefined;
}
