import React, { useState } from 'react';
import { Image as ImageIcon, Download, Sparkles, Loader2 } from 'lucide-react';
import { isBrowserOnline, resolveBackendEndpoint } from '../utils/platform';

interface ImageStudioModalProps {
  zipCode: string;
  winningStoreName: string;
  cartItemNames: string[];
}

type ImageResolution = '1K' | '2K' | '4K';
type AspectRatioOption = '4:3' | '1:1' | '16:9';

export default function ImageStudioModal({
  zipCode,
  winningStoreName,
  cartItemNames,
}: ImageStudioModalProps) {
  const defaultPrompt =
    cartItemNames.length > 0
      ? `Overhead editorial food photography of fresh grocery ingredients (${cartItemNames
          .slice(0, 6)
          .join(', ')}) arranged neatly on a light travertine kitchen counter, natural morning window light, crisp studio detail`
      : 'Overhead editorial food photography of fresh produce, artisan bread, whole milk, and farm eggs on a light travertine counter, natural morning light';

  const [prompt, setPrompt] = useState(defaultPrompt);
  const [imageSize, setImageSize] = useState<ImageResolution>('1K');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>('4:3');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedImage, setGeneratedImage] = useState<{
    url: string;
    size: ImageResolution;
    model: string;
    prompt: string;
    timestamp: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || isGenerating) return;

    if (!isBrowserOnline()) {
      setError('Image generation requires an internet connection. All other grocery list and price comparison tools work offline.');
      return;
    }

    setIsGenerating(true);
    setError(null);

    try {
      const response = await fetch(resolveBackendEndpoint('/api/generate-image'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          imageSize,
          aspectRatio,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to generate image.');
      }

      const imageUrl = typeof data.imageUrl === 'string' ? data.imageUrl : '';
      if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(imageUrl)) {
        throw new Error('Received an invalid image response from the visual studio service.');
      }

      setGeneratedImage({
        url: imageUrl,
        size: data.imageSize || imageSize,
        model: typeof data.model === 'string' && data.model ? data.model : 'gemini-nano-banana-2.1',
        prompt: prompt.trim(),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      });
    } catch (err: any) {
      setError(err.message || 'Image generation failed. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const presetPrompts = [
    {
      label: 'Visualize My Current Cart',
      text: `Studio kitchen counter flat-lay of ${
        cartItemNames.slice(0, 6).join(', ') || 'fresh groceries'
      } unpacked from a ${winningStoreName} paper grocery bag, natural daylight, 8k commercial photography`,
    },
    {
      label: 'Family Dinner Meal Prep',
      text: `Cooked weeknight family dinner made from ${
        cartItemNames.slice(0, 4).join(', ') || 'chicken breast, pasta, and fresh produce'
      }, plated on ceramic stoneware, warm dining table lighting`,
    },
    {
      label: 'Weekly Ad Hero Banner',
      text: `Fresh farmers market produce display with crisp strawberries, bananas, avocados, and artisan bread in ZIP ${zipCode}, clean editorial retail photography`,
    },
  ];

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Controls Column */}
        <div className="lg:col-span-5 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Cart & Meal Visual Studio
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Powered by <span className="font-mono text-slate-700">gemini-nano-banana-2.1</span> · Select 1K, 2K, or 4K output resolution.
            </p>
          </div>

          <form onSubmit={handleGenerate} className="space-y-4">
            {/* Resolution Size Selector (1K, 2K, 4K) */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Output Resolution Size
              </label>
              <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 rounded-lg">
                {(['1K', '2K', '4K'] as ImageResolution[]).map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => setImageSize(size)}
                    className={`py-2 px-3 text-xs font-mono font-semibold rounded-md transition-all whitespace-nowrap ${
                      imageSize === size
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {size} Resolution
                  </button>
                ))}
              </div>
            </div>

            {/* Aspect Ratio Selector */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Frame Aspect Ratio
              </label>
              <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 rounded-lg">
                {(['4:3', '1:1', '16:9'] as AspectRatioOption[]).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setAspectRatio(ratio)}
                    className={`py-1.5 px-3 text-xs font-mono font-medium rounded-md transition-all whitespace-nowrap ${
                      aspectRatio === ratio
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            {/* Prompt Input */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Visual Description Prompt
              </label>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe the grocery item, recipe dish, or basket layout..."
                className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            {/* Quick Presets */}
            <div className="space-y-1.5">
              <span className="block text-xs text-slate-500">
                One-Click Cart Prompts:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {presetPrompts.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setPrompt(p.text)}
                    className="px-2.5 py-1 text-xs text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={isGenerating || !prompt.trim()}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating {imageSize} Image...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Generate {imageSize} Visual
                </>
              )}
            </button>
          </form>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}
        </div>

        {/* Right Preview Canvas */}
        <div className="lg:col-span-7">
          <div className="border border-slate-200 rounded-xl bg-slate-50/70 p-4 min-h-[380px] flex flex-col justify-between">
            {generatedImage ? (
              <div className="space-y-3">
                <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                  <img
                    src={generatedImage.url}
                    alt={generatedImage.prompt}
                    referrerPolicy="no-referrer"
                    className="w-full h-auto max-h-[420px] object-contain mx-auto"
                  />
                </div>
                <div className="flex items-center justify-between gap-4 pt-1">
                  <div className="text-xs text-slate-500 truncate">
                    <span className="font-mono font-semibold text-slate-800">
                      {generatedImage.size}
                    </span>
                    <span className="mx-1.5">·</span>
                    <span>{generatedImage.model}</span>
                    <span className="mx-1.5">·</span>
                    <span>{generatedImage.timestamp}</span>
                  </div>
                  <a
                    href={generatedImage.url}
                    download={`carttally-${generatedImage.size.toLowerCase()}-${Date.now()}.png`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download {generatedImage.size} PNG
                  </a>
                </div>
              </div>
            ) : (
              <div className="my-auto text-center py-16 px-4">
                <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center mx-auto mb-3 text-slate-600">
                  <ImageIcon className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-semibold text-slate-800">
                  High-Resolution Cart & Meal Visualizer
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                  Choose <span className="font-mono font-medium">1K</span>,{' '}
                  <span className="font-mono font-medium">2K</span>, or{' '}
                  <span className="font-mono font-medium">4K</span> resolution on the left and generate a studio-grade photo of your grocery haul or meal plan.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
