import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Info, ShoppingBag, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SafeImage } from '../components/SafeImage';
import type { Order } from '../types';

export function CartCheckoutPage() {
  const {
    user,
    cart,
    updateCartQuantity,
    removeFromCart,
    placeOrder,
    lastOrder,
    showToast,
  } = useApp();
  const navigate = useNavigate();

  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '+91 98610 11223');
  const [street, setStreet] = useState('Plot 42, Saheed Nagar');
  const [city, setCity] = useState(user?.district || 'Bhubaneswar');
  const [stateName, setStateName] = useState('Odisha');
  const [pincode, setPincode] = useState('751007');
  const [paymentMethod, setPaymentMethod] = useState<Order['paymentMethod']>('Demo UPI');

  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const shippingFee = subtotal === 0 || subtotal >= 999 ? 0 : 75;
  const totalAmount = subtotal + shippingFee;

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      showToast('Please sign in on the common login page to complete checkout.', 'info');
      navigate('/login?redirect=/cart');
      return;
    }
    setSubmitting(true);
    try {
      const order = await placeOrder({
        shippingAddress: {
          fullName: fullName || user.fullName,
          phone,
          street,
          city,
          state: stateName,
          pincode,
        },
        paymentMethod,
      });
      setConfirmedOrder(order);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Checkout failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  const displayConfirmation = confirmedOrder;

  if (displayConfirmation) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="bg-[#FBF8F2] border border-[#29251F]/12 p-8 sm:p-10 space-y-6">
          <div className="flex items-start gap-4">
            <CheckCircle2 className="w-8 h-8 text-[#53634A] shrink-0 mt-1" />
            <div className="space-y-1">
              <p className="text-xs uppercase tracking-[0.2em] text-[#53634A]">
                Demonstration Order Confirmed
              </p>
              <h1 className="font-serif text-3xl sm:text-4xl text-[#29251F]">
                Order {displayConfirmation.orderNumber}
              </h1>
              <p className="text-sm text-[#665D52]">
                This order has been recorded in RUPANTARA’s demonstration ledger and routed directly to the assigned Odisha artisan dashboard. No real financial payment was charged.
              </p>
            </div>
          </div>

          <div className="border-y border-[#29251F]/10 py-5 space-y-4">
            {displayConfirmation.items.map((item, idx) => (
              <div key={`${item.productId}-${idx}`} className="flex items-start justify-between gap-4 text-sm">
                <div>
                  <p className="font-medium text-[#29251F]">
                    {item.name} × {item.quantity}
                  </p>
                  <p className="text-xs text-[#665D52]">
                    {item.artisanName} · {item.craftName}
                  </p>
                  {item.customization && (
                    <p className="text-xs text-[#A64B35] mt-1">
                      Custom Spec: {item.customization.artStyle} · {item.customization.colorCombination} ·{' '}
                      {item.customization.placement}
                    </p>
                  )}
                </div>
                <span className="font-mono tabular-nums text-[#29251F]">
                  ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
            <div className="space-y-1">
              <p className="uppercase tracking-widest text-[#665D52]">Shipping Destination</p>
              <p className="text-[#29251F] font-medium">{displayConfirmation.shippingAddress.fullName}</p>
              <p className="text-[#665D52]">
                {displayConfirmation.shippingAddress.street}, {displayConfirmation.shippingAddress.city},{' '}
                {displayConfirmation.shippingAddress.state} {displayConfirmation.shippingAddress.pincode}
              </p>
              <p className="text-[#665D52]">{displayConfirmation.shippingAddress.phone}</p>
            </div>
            <div className="space-y-1 sm:text-right">
              <p className="uppercase tracking-widest text-[#665D52]">Order Summary</p>
              <p className="text-[#29251F]">Method: {displayConfirmation.paymentMethod}</p>
              <p className="text-[#29251F]">Status: {displayConfirmation.status}</p>
              <p className="font-mono text-lg font-semibold tabular-nums text-[#A64B35] pt-1">
                Total: ₹{displayConfirmation.totalAmount.toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-4">
            <Link
              to="/dashboard/buyer"
              className="px-6 py-3 bg-[#A64B35] text-[#FBF8F2] text-sm font-medium hover:bg-[#8A3B28]"
            >
              Track Order in Customer Dashboard
            </Link>
            <Link
              to="/marketplace"
              className="px-6 py-3 border border-[#29251F]/25 text-[#29251F] text-sm font-medium hover:bg-[#EFE7D8]"
            >
              Continue Exploring
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-[#A64B35]">
            Shopping Bag & Demonstration Checkout
          </p>
          <h1 className="font-serif text-4xl text-[#29251F]">Your RUPANTARA Bag</h1>
        </div>
        {lastOrder && (
          <Link to="/dashboard/buyer" className="text-xs text-[#692C36] underline underline-offset-4">
            View Previous Order ({lastOrder.orderNumber})
          </Link>
        )}
      </div>

      {cart.length === 0 ? (
        <div className="bg-[#FBF8F2] border border-[#29251F]/10 p-12 text-center space-y-4">
          <ShoppingBag className="w-10 h-10 text-[#A64B35] mx-auto opacity-80" />
          <h2 className="font-serif text-3xl text-[#29251F]">Your shopping bag is currently empty</h2>
          <p className="text-sm text-[#665D52] max-w-md mx-auto">
            Explore handcrafted Mayurbhanj crafts, Tassar textiles, or personalize your own creation in KalaMorph AI Studio.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link to="/marketplace" className="px-5 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-sm font-medium">
              Browse Marketplace
            </Link>
            <Link to="/customize" className="px-5 py-2.5 border border-[#29251F]/25 text-sm font-medium">
              Customize a Product
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Cart Items */}
          <div className="lg:col-span-7 space-y-4">
            {cart.map((item) => (
              <div
                key={item.cartItemId}
                className="bg-[#FBF8F2] border border-[#29251F]/10 p-5 flex flex-col sm:flex-row gap-5"
              >
                <div className="w-full sm:w-28 h-28 shrink-0 bg-[#EFE7D8] overflow-hidden">
                  <SafeImage src={item.image} alt={item.name} className="w-full h-full object-cover" />
                </div>

                <div className="flex-1 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-serif text-xl text-[#1C2420]">{item.name}</h3>
                        {item.creatorType === 'STUDENT' && (
                          <span className="px-2 py-0.5 rounded bg-[#1B3B2F] text-[#FFFFFF] text-[10px] font-semibold uppercase tracking-wider">
                            Student Creator · 0% Commission
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#58635D]">
                        {item.artisanName}
                        {item.studentCollege ? ` (${item.studentCollege})` : ''} · {item.craftName}
                      </p>
                    </div>
                    <span className="font-mono text-base font-medium tabular-nums text-[#1C2420]">
                      ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                    </span>
                  </div>

                  {item.customization ? (
                    <div className="p-3 bg-[#F7F1E6] border border-[#C5A15B]/40 text-xs space-y-1">
                      <p className="font-medium text-[#692C36]">Saved Customization Specifications</p>
                      <p className="text-[#665D52]">
                        {item.customization.productType} · {item.customization.artStyle} ·{' '}
                        {item.customization.colorCombination} · {item.customization.placement} (
                        {item.customization.motifDensity})
                      </p>
                      {item.customization.notes && (
                        <p className="text-[#665D52] italic">Note: “{item.customization.notes}”</p>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-[#665D52]">
                      {item.selectedColor} {item.selectedSize ? `· ${item.selectedSize}` : ''}
                    </p>
                  )}

                  <div className="flex items-center justify-between pt-2">
                    <div className="inline-flex items-center border border-[#29251F]/20 bg-[#F7F1E6]">
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(item.cartItemId, -1)}
                        className="px-2.5 py-1 text-sm hover:bg-[#EFE7D8]"
                      >
                        −
                      </button>
                      <span className="px-3 py-1 font-mono text-xs tabular-nums">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(item.cartItemId, 1)}
                        className="px-2.5 py-1 text-sm hover:bg-[#EFE7D8]"
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeFromCart(item.cartItemId)}
                      className="inline-flex items-center gap-1 text-xs text-[#665D52] hover:text-[#692C36]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Checkout Form */}
          <form
            onSubmit={handleCheckout}
            className="lg:col-span-5 bg-[#FBF8F2] border border-[#29251F]/12 p-6 sm:p-7 space-y-5"
          >
            <div className="flex items-start gap-2.5 p-3.5 bg-[#EFE7D8] text-xs text-[#692C36]">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <p>
                <strong>Demonstration Checkout:</strong> Places a live order into the Artisan and Customer dashboards without processing real payments.
              </p>
            </div>

            <div className="space-y-3">
              <h2 className="font-serif text-2xl text-[#29251F]">Delivery Details</h2>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Recipient Full Name"
                className="w-full px-3.5 py-2.5 bg-[#F7F1E6] border border-[#29251F]/20 text-sm"
              />
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Phone Number"
                className="w-full px-3.5 py-2.5 bg-[#F7F1E6] border border-[#29251F]/20 text-sm"
              />
              <input
                type="text"
                required
                value={street}
                onChange={(e) => setStreet(e.target.value)}
                placeholder="Street Address / Landmark"
                className="w-full px-3.5 py-2.5 bg-[#F7F1E6] border border-[#29251F]/20 text-sm"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="City"
                  className="px-3 py-2 bg-[#F7F1E6] border border-[#29251F]/20 text-sm"
                />
                <input
                  type="text"
                  required
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  placeholder="State"
                  className="px-3 py-2 bg-[#F7F1E6] border border-[#29251F]/20 text-sm"
                />
                <input
                  type="text"
                  required
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  placeholder="PIN"
                  className="px-3 py-2 bg-[#F7F1E6] border border-[#29251F]/20 text-sm"
                />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs uppercase tracking-widest text-[#665D52]">
                Demonstration Payment Mode
              </p>
              <div className="grid grid-cols-1 gap-2">
                {(['Demo UPI', 'Demo Card', 'Demo Cash on Delivery'] as const).map((method) => (
                  <label
                    key={method}
                    className={`flex items-center gap-3 px-3.5 py-2.5 border text-sm cursor-pointer ${
                      paymentMethod === method
                        ? 'border-[#A64B35] bg-[#F7F1E6]'
                        : 'border-[#29251F]/15'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={paymentMethod === method}
                      onChange={() => setPaymentMethod(method)}
                      className="accent-[#A64B35]"
                    />
                    <span>{method}</span>
                  </label>
                ))}
              </div>
            </div>

            <dl className="border-t border-[#29251F]/10 pt-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-[#665D52]">Subtotal</dt>
                <dd className="font-mono tabular-nums">₹{subtotal.toLocaleString('en-IN')}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#665D52]">Shipping (Free above ₹999)</dt>
                <dd className="font-mono tabular-nums">
                  {shippingFee === 0 ? 'Free' : `₹${shippingFee}`}
                </dd>
              </div>
              <div className="flex justify-between font-semibold text-base pt-2 border-t border-[#29251F]/10">
                <dt>Total (Demo)</dt>
                <dd className="font-mono tabular-nums text-[#A64B35]">
                  ₹{totalAmount.toLocaleString('en-IN')}
                </dd>
              </div>
            </dl>

            {cart.some((item) => item.creatorType === 'STUDENT') && (
              <div className="p-3 rounded-lg bg-[#1B3B2F]/8 border border-[#1B3B2F]/20 text-xs text-[#1B3B2F]">
                <strong>Rupantara Campus Collective:</strong> 0% platform commission applies to student items — 100% of each student item’s listed price is credited to the student creator. Shipping/payment charges are separate.
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl bg-[#1B3B2F] text-[#FFFFFF] text-sm font-medium hover:bg-[#163026] transition-colors"
            >
              {submitting
                ? 'Confirming Order...'
                : user
                  ? 'Complete Demonstration Order'
                  : 'Sign In to Complete Checkout'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
