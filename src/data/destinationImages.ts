interface DestinationImage {
 file: string
 alt: string
}

const DESTINATION_IMAGES:Record<string,DestinationImage>={
 goa:{
  file:'goa.webp',
  alt:'Rocky shore and sea at Tiracol Rocks Beach in Querim, Goa.',
 },
 manali:{
  file:'manali.webp',
  alt:'Snow-covered Himalayan peaks rising above the mountain town of Manali.',
 },
 coorg:{
  file:'coorg.webp',
  alt:'Water cascading over Abbey Falls in Coorg, surrounded by greenery.',
 },
 hampi:{
  file:'hampi.webp',
  alt:'Vittala Temple gopura and stone chariot in Hampi, Karnataka.',
 },
 jaipur:{
  file:'jaipur.webp',
  alt:'Hawa Mahal and decorated horses in Jaipur, Rajasthan.',
 },
 munnar:{
  file:'munnar.webp',
  alt:'Tea gardens across misty rolling hills in Munnar, Kerala.',
 },
 ooty:{
  file:'ooty.webp',
  alt:'A green hillside descending toward a lake in Ooty, Tamil Nadu.',
 },
 pondicherry:{
  file:'pondicherry.webp',
  alt:'Yellow and white heritage building with a red tiled roof in Pondicherry.',
 },
}

const GENERIC_IMAGE:DestinationImage={
 file:'generic-travel.webp',
 alt:'A traveler with a backpack walking through a flowered mountain meadow.',
}

export function destinationImage(destination:string):DestinationImage&{src:string}{
 const image=DESTINATION_IMAGES[destination.trim().toLowerCase()]??GENERIC_IMAGE
 return {...image,src:`${import.meta.env.BASE_URL}images/${image.file}`}
}
