import {FormControl, FormGroup} from '@angular/forms';
import {EditStreamComponent} from './edit-stream.component';

describe('Stream thumbnail selection', () => {
  let component: EditStreamComponent;

  beforeEach(() => {
    component = Object.create(EditStreamComponent.prototype);
    Object.assign(component, {
      defaultThumbnail: 'assets/images/default-banner-2.jpg',
      selectedThumbnail: null, thumbnailPreview: null, thumbnailError: '',
      isUploading: false, dragDepth: 0, thumbnailDragActive: false,
      streamForm: new FormGroup({thumbnail: new FormControl('')})
    });
    spyOn(URL, 'createObjectURL').and.returnValue('blob:thumbnail');
    spyOn(URL, 'revokeObjectURL');
  });

  const files = (...items: File[]) => items as unknown as FileList;
  const image = () => new File(['image'], 'thumbnail.png', {type: 'image/png'});

  it('previews a chosen file and restores the default on undo', () => {
    expect(component.thumbnailSource).toBe(component.defaultThumbnail);
    const file = image();
    const input = {files: files(file), value: 'thumbnail.png'} as HTMLInputElement;
    component.onThumbnailSelected(input);
    expect(component.selectedThumbnail).toBe(file);
    expect(component.thumbnailSource).toBe('blob:thumbnail');
    expect(input.value).toBe('');
    component.clearThumbnailSelection();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:thumbnail');
    expect(component.thumbnailSource).toBe(component.defaultThumbnail);
  });

  it('accepts a drop without relying on the native file input', () => {
    const file = image();
    const preventDefault = jasmine.createSpy('preventDefault');
    component.onThumbnailDrop({preventDefault, dataTransfer: {files: files(file)}} as unknown as DragEvent);
    expect(preventDefault).toHaveBeenCalled();
    expect(component.selectedThumbnail).toBe(file);
    expect(component.thumbnailDragActive).toBeFalse();
  });

  it('keeps the previous selection when a new file is invalid', () => {
    const file = image();
    component.onThumbnailSelected({files: files(file), value: ''} as HTMLInputElement);
    for (const invalid of [files(new File(['x'], 'bad.svg', {type: 'image/svg+xml'})), files(image(), image()), files(new File([], 'empty.png', {type: 'image/png'}))]) {
      component.onThumbnailSelected({files: invalid, value: ''} as HTMLInputElement);
      expect(component.selectedThumbnail).toBe(file);
      expect(component.thumbnailError).not.toBe('');
    }
  });

  it('restores the saved thumbnail and ignores changes during upload', () => {
    component.streamForm.get('thumbnail')!.setValue('saved.jpg');
    expect(component.thumbnailSource).toContain('/static/saved.jpg');
    component.isUploading = true;
    component.onThumbnailSelected({files: files(image()), value: ''} as HTMLInputElement);
    expect(component.selectedThumbnail).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('loads the existing local date and time into the compact fields', () => {
    component.streamForm.addControl('day', new FormControl(''));
    component.streamForm.addControl('time', new FormControl(''));
    Reflect.get(component, 'setDayInForm').call(component, new Date(2026, 0, 3, 8, 5));
    expect(component.streamForm.get('day')!.value).toBe('2026-01-03');
    expect(component.streamForm.get('time')!.value).toBe('08:05');
  });

  it('saves the chosen date and time in local time without parsing the date as UTC', () => {
    component.streamForm.addControl('day', new FormControl('2026-07-14'));
    component.streamForm.addControl('time', new FormControl('00:05'));
    const createStream = jasmine.createSpy('createStream').and.returnValue(null);
    Object.assign(component, {isEdit: false, streamService: {createStream}, currentUser: {uuid: 'owner', channel_uuid: 'channel'}, progress: {upload: 0}});
    spyOn<any>(component, 'handleSave');
    component.save();
    const savedDate: Date = createStream.calls.mostRecent().args[0].date;
    expect([savedDate.getFullYear(), savedDate.getMonth(), savedDate.getDate(), savedDate.getHours(), savedDate.getMinutes()]).toEqual([2026, 6, 14, 0, 5]);
  });
});
