import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CircleChevronRight, Sparkles } from "lucide-react";
import { getActiveOffers } from "../services/offers";

const OffersSection = () => {
  const { data = [] } = useQuery({
    queryKey: ["active-offers"],
    queryFn: getActiveOffers,
  });

  if (!data.length) return null;

  return (
    <section id="ofertas" className="mx-auto my-12 w-full max-w-[1000px] px-5 sm:px-8">
      <div className="mb-6 flex items-center justify-center gap-3">
        <span className="h-px w-[35px] bg-gradient-to-r from-transparent via-[#b8944a] to-transparent sm:w-[80px]" />
        <h2 className="my-2 font-serif text-[2rem] font-medium tracking-[4px] text-[#f4df9b] [text-shadow:0_0_10px_rgba(218,174,65,0.25)] sm:text-[2.5rem]">
          OFERTAS
        </h2>
        <span className="h-px w-[35px] bg-gradient-to-r from-transparent via-[#b8944a] to-transparent sm:w-[80px]" />
      </div>

      <div className="mx-auto grid w-full grid-cols-1 gap-5">
        {data.map((offer) => (
          <Link
            key={offer.id}
            to={`/ofertas/${offer.slug}`}
            className="group mx-auto flex w-full max-w-[720px] min-w-0 flex-col overflow-hidden rounded-[14px] border-[1.5px] border-[rgba(212,175,55,0.7)] bg-[#08000c] shadow-[0_0_10px_rgba(212,175,55,0.3)] transition-all duration-300 hover:shadow-[0_0_20px_rgba(212,175,55,0.65)] sm:rounded-[16px]"
          >
            {offer.image_url && (
              <div className="w-full shrink-0 overflow-hidden bg-black">
                <img
                  src={offer.image_url}
                  alt={offer.image_alt || offer.title}
                  loading="lazy"
                  className="block h-auto max-h-none w-full object-contain"
                />
              </div>
            )}
            <div className="flex min-w-0 flex-1 flex-col justify-center p-5 sm:p-7 md:p-8">
              <div className="mb-3 flex items-center gap-2 text-[#d4af37]">
                <Sparkles size={17} />
                <span className="text-xs font-semibold tracking-[0.2em]">OFERTA ESPECIAL</span>
              </div>
              <h3 className="mb-3 font-AbrilFatface text-[23px] leading-tight text-[#d4af37] sm:text-[27px] md:text-[31px]">
                {offer.title}
              </h3>
              <p className="mb-5 text-[15px] leading-[1.6] text-[#d8d0df] sm:text-[16px] md:text-[18px]">
                {offer.summary}
              </p>
              <div className="mt-auto flex items-center justify-between gap-3">
                <span className="text-[21px] font-bold text-[#dbb241] sm:text-[24px]">
                  ${Number(offer.price).toLocaleString("es-CL")} {offer.currency}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1.5 text-[14px] font-semibold text-[#d4af37] sm:text-[16px]">
                  Ver oferta <CircleChevronRight size={22} />
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
};

export default OffersSection;
