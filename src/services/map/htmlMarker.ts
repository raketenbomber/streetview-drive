import type { LatLng } from '../../types/geo';

export interface HtmlMarker {
  setPosition(position: LatLng): void;
  setRotation(degrees: number): void;
  setMap(map: google.maps.Map | null): void;
  readonly element: HTMLElement;
}

type HtmlMarkerConstructor = new (position: LatLng, element: HTMLElement, zIndex: number) => HtmlMarker;

let markerClass: HtmlMarkerConstructor | null = null;

/**
 * HTML-Marker auf Basis von `google.maps.OverlayView` – funktioniert ohne Map-ID und mit
 * JSON-Styles. Die Klasse kann erst nach dem Laden der API definiert werden.
 */
export function getHtmlMarkerClass(): HtmlMarkerConstructor {
  if (markerClass) return markerClass;

  class OverlayMarker extends google.maps.OverlayView implements HtmlMarker {
    private position: google.maps.LatLng;
    private rotation = 0;

    constructor(
      position: LatLng,
      readonly element: HTMLElement,
      zIndex: number,
    ) {
      super();
      this.position = new google.maps.LatLng(position.lat, position.lng);
      element.style.position = 'absolute';
      element.style.zIndex = String(zIndex);
      element.style.willChange = 'transform';
    }

    override onAdd(): void {
      this.getPanes()?.overlayMouseTarget.append(this.element);
    }

    override draw(): void {
      const point = this.getProjection()?.fromLatLngToDivPixel(this.position);
      if (!point) return;
      this.element.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%) rotate(${this.rotation}deg)`;
    }

    override onRemove(): void {
      this.element.remove();
    }

    setPosition(position: LatLng): void {
      this.position = new google.maps.LatLng(position.lat, position.lng);
      this.draw();
    }

    setRotation(degrees: number): void {
      this.rotation = degrees;
      this.draw();
    }
  }

  markerClass = OverlayMarker;
  return markerClass;
}

export function createMarkerElement(kind: 'start' | 'via' | 'end' | 'vehicle', label?: string): HTMLElement {
  const element = document.createElement('div');
  element.className = `map-marker map-marker--${kind}`;
  if (kind === 'vehicle') {
    element.innerHTML =
      '<svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="rgba(61,139,255,0.22)"/><path d="M20 7 L29 30 L20 25 L11 30 Z" fill="#ffffff" stroke="#3d8bff" stroke-width="2.5" stroke-linejoin="round"/></svg>';
  } else {
    element.textContent = label ?? '';
  }
  return element;
}
