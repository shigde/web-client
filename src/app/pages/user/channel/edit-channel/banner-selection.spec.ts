import {EditChannelComponent} from './edit-channel.component';

describe('Channel banner selection', () => {
  let component: EditChannelComponent;
  const file = () => new File(['image'], 'banner.png', {type: 'image/png'});
  const files = (...items: File[]) => items as unknown as FileList;

  beforeEach(() => {
    component = Object.create(EditChannelComponent.prototype);
    Object.assign(component, {defaultBanner: 'assets/images/default-banner-2.jpg', bannerPreview: null, selectedBanner: null, bannerError: '', isUploading: false, dragDepth: 0});
    spyOn(URL, 'createObjectURL').and.returnValue('blob:banner');
    spyOn(URL, 'revokeObjectURL');
  });

  it('previews a dropped file and restores the saved banner on undo', () => {
    Object.assign(component, {channel: {banner_name: 'saved.png'}});
    const selected = file();
    component.onBannerDrop({preventDefault() {}, dataTransfer: {files: files(selected)}} as unknown as DragEvent);
    expect(component.selectedBanner).toBe(selected);
    expect(component.bannerSource).toBe('blob:banner');
    component.clearBannerSelection();
    expect(component.bannerSource).toBe('/static/saved.png');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:banner');
  });

  it('shows the default without a saved banner and resets the file input', () => {
    expect(component.bannerSource).toBe(component.defaultBanner);
    const input = {files: files(file()), value: 'banner.png'} as HTMLInputElement;
    component.onBannerSelected(input);
    expect(input.value).toBe('');
    component.clearBannerSelection();
    expect(component.bannerSource).toBe(component.defaultBanner);
  });

  it('keeps the existing selection when a replacement is invalid', () => {
    const selected = file();
    component.onBannerSelected({files: files(selected), value: ''} as HTMLInputElement);
    for (const invalid of [files(file(), file()), files(new File(['x'], 'bad.svg', {type: 'image/svg+xml'})), files(new File([], 'empty.png', {type: 'image/png'}))]) {
      component.onBannerSelected({files: invalid, value: ''} as HTMLInputElement);
      expect(component.selectedBanner).toBe(selected);
      expect(component.bannerError).not.toBe('');
    }
  });

  it('ignores a replacement during upload', () => {
    component.isUploading = true;
    component.onBannerSelected({files: files(file()), value: ''} as HTMLInputElement);
    expect(component.selectedBanner).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});
