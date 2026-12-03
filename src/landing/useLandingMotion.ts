import { useEffect, type RefObject } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/**
 * Landing-page motion: hero entrance, scroll reveals, module/benefit staggering,
 * ambient parallax and the reading-progress bar. The returned cleanup reverts
 * every tween, ScrollTrigger and inline style, including when the visitor leaves
 * the landing page mid-scroll.
 */
export function useLandingMotion(rootRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const reveals = Array.from(root.querySelectorAll<HTMLElement>('.reveal-section'));

    if (reduceMotion) {
      for (const element of reveals) element.classList.add('is-visible');
      return;
    }

    const context = gsap.context(() => {
      gsap.fromTo(
        '.hero-stagger',
        { y: 20, autoAlpha: 0 },
        {
          y: 0,
          autoAlpha: 1,
          duration: 0.85,
          stagger: 0.09,
          ease: 'power3.out',
          delay: 0.1,
        }
      );

      gsap.from('.hero-skill-bar', {
        scaleX: 0,
        duration: 1.1,
        stagger: 0.14,
        ease: 'power3.out',
        delay: 0.35,
      });

      gsap.fromTo(
        '#heroPulseLine',
        { strokeDashoffset: 220 },
        { strokeDashoffset: 0, duration: 1.6, ease: 'power2.out', delay: 0.4 }
      );

      for (const element of reveals) {
        gsap.to(element, {
          opacity: 1,
          y: 0,
          duration: 0.8,
          ease: 'power2.out',
          scrollTrigger: { trigger: element, start: 'top 88%', once: true },
        });
      }

      gsap.utils.toArray<HTMLElement>('.module-stagger-card').forEach((card, index) => {
        gsap.fromTo(
          card,
          { y: 30, autoAlpha: 0 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.7,
            delay: (index % 3) * 0.06,
            ease: 'power2.out',
            scrollTrigger: { trigger: card, start: 'top 92%', once: true },
          }
        );
      });

      gsap.utils.toArray<HTMLElement>('.benefit-stagger-card').forEach((card, index) => {
        gsap.fromTo(
          card,
          { y: 24, autoAlpha: 0 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.65,
            delay: (index % 2) * 0.08,
            ease: 'power2.out',
            scrollTrigger: { trigger: card, start: 'top 92%', once: true },
          }
        );
      });

      gsap.utils.toArray<HTMLElement>('.parallax-layer').forEach((layer) => {
        const speed = Number(layer.dataset.parallaxSpeed ?? 0);
        if (!speed) return;
        gsap.to(layer, {
          y: () => -window.innerHeight * speed * 0.5,
          ease: 'none',
          scrollTrigger: {
            trigger: layer.closest('section') ?? layer,
            start: 'top bottom',
            end: 'bottom top',
            scrub: 0.4,
          },
        });
      });

      gsap.to('#globalScrollProgress', {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: {
          trigger: root,
          start: 'top top',
          end: 'bottom bottom',
          scrub: 0.25,
        },
      });

      ScrollTrigger.refresh();
    }, root);

    return () => context.revert();
  }, [rootRef]);
}
