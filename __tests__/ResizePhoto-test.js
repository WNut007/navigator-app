import ImageResizer from '@bam.tech/react-native-image-resizer';
import { resizePhoto } from '../src/utils';

jest.mock('@bam.tech/react-native-image-resizer', () => ({ __esModule: true, default: { createResizedImage: jest.fn() } }));
jest.mock('react-native-config', () => ({}));
jest.mock('../tamagui.config', () => ({ themes: {} }));
jest.mock('../navigator.config', () => ({}));
jest.mock('@fleetbase/sdk', () => ({ Collection: class {}, lookup: jest.fn() }));
jest.mock('../src/hooks/use-app-theme', () => ({ APP_THEME_KEY: 'theme' }));
jest.mock('../src/utils/storage', () => ({ __esModule: true, default: {}, getString: jest.fn() }));
jest.mock('../src/utils/dates', () => ({ parseISO: jest.fn() }));
jest.mock('../src/utils/format', () => ({ capitalize: jest.fn() }));
jest.mock('../src/utils/tr', () => ({ tr: (text) => text }));

describe('resizePhoto', () => {
    beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => {}));
    afterEach(() => jest.restoreAllMocks());

    it('fits the photo in a square box and drops its EXIF', async () => {
        ImageResizer.createResizedImage.mockResolvedValue({ uri: 'file:///small.jpg' });
        await expect(resizePhoto('file:///photo.jpg')).resolves.toBe('file:///small.jpg');
        const [uri, width, height, format, , , , keepMeta, options] = ImageResizer.createResizedImage.mock.calls[0];
        expect([uri, width, height, format, keepMeta, options]).toEqual(['file:///photo.jpg', 1024, 1024, 'JPEG', false, { mode: 'contain', onlyScaleDown: true }]);
    });

    it('sends the original when the resizer fails', async () => {
        ImageResizer.createResizedImage.mockRejectedValue(new Error('no module'));
        await expect(resizePhoto('file:///photo.jpg')).resolves.toBe('file:///photo.jpg');
    });
});
