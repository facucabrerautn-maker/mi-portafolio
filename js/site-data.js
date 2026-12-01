/* ==========================================================================
   Datos del sitio: ÚNICO lugar donde se editan tus enlaces de contacto.
   Los usan la página Contacto (js/contact-page.js) y el footer (js/layout.js).
   `icon` es el nombre de un ícono de js/icons.js; el texto de cada enlace sale de i18n (contact.<key>).
   Se carga en el <head>, antes de js/layout.js.
   ========================================================================== */
window.SITE = {
  name: 'Facundo Cabrera',
  email: 'cabrerafacu4@gmail.com',
  contacts: [
    { key: 'github',   icon: 'github',   href: 'https://github.com/facucabrerautn-maker', external: true },
    { key: 'linkedin', icon: 'linkedin', href: 'https://www.linkedin.com/in/facundo-cabrera-374588436/', external: true },
    { key: 'email',    icon: 'gmail',    href: 'mailto:cabrerafacu4@gmail.com', external: false },
    { key: 'whatsapp', icon: 'whatsapp', href: 'https://wa.me/542616564411', external: true }   // +54 261 656 4411
  ]
};
