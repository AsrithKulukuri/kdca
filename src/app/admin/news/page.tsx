"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Edit2, Trash2, LogOut, CheckCircle, XCircle, Settings, Image as ImageIcon, Link as LinkIcon, RefreshCw, Info } from "lucide-react";
import toast from "react-hot-toast";
import { getCurrentAdminSession, logoutAdmin } from "@/lib/db";

interface NewsItem {
  id: string;
  tag: string;
  title: string;
  date: string;
  link: string | null;
  image_url: string | null;
  is_published: boolean;
  created_at: string;
}

export default function AdminNewsPage() {
  const router = useRouter();
  const [session, setSession] = useState<any>(null);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  
  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<NewsItem | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Form state
  const [formData, setFormData] = useState({
    tag: "",
    title: "",
    date: new Date().toISOString().split("T")[0],
    link: "",
    image_url: "",
    is_published: true
  });

  useEffect(() => {
    const init = async () => {
      const activeSession = await getCurrentAdminSession();
      if (!activeSession) {
        toast.error("Session expired. Please log in.");
        router.push("/admin");
        return;
      }
      setSession(activeSession);
      await fetchNews();
    };
    init();
  }, [router]);

  const fetchNews = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/news?admin=true");
      const data = await res.json();
      if (data.success) {
        setNews(data.news || []);
      }
    } catch {
      toast.error("Failed to load news");
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenModal = (item?: NewsItem) => {
    if (item) {
      setEditingItem(item);
      setFormData({
        tag: item.tag,
        title: item.title,
        date: item.date,
        link: item.link || "",
        image_url: item.image_url || "",
        is_published: item.is_published
      });
    } else {
      setEditingItem(null);
      setFormData({
        tag: "",
        title: "",
        date: new Date().toISOString().split("T")[0],
        link: "",
        image_url: "",
        is_published: true
      });
    }
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.tag || !formData.title || !formData.date) {
      toast.error("Tag, Title, and Date are required");
      return;
    }
    
    setIsSaving(true);
    try {
      const method = editingItem ? "PATCH" : "POST";
      const body = {
        ...formData,
        ...(editingItem && { id: editingItem.id })
      };

      const res = await fetch("/api/news", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      
      const data = await res.json();
      if (data.success) {
        toast.success(editingItem ? "News updated!" : "News added!");
        setIsModalOpen(false);
        fetchNews();
      } else {
        toast.error(data.error || "Failed to save");
      }
    } catch {
      toast.error("Network error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this news item?")) return;
    
    try {
      const res = await fetch(`/api/news?id=${id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("News deleted");
        fetchNews();
      }
    } catch {
      toast.error("Failed to delete");
    }
  };

  const handleLogout = async () => {
    await logoutAdmin();
    router.push("/admin");
  };

  if (!session) return <div className="min-h-screen bg-[#0a0003]" />;

  return (
    <div className="min-h-screen bg-[#0a0003] text-white font-sans">
      {/* Admin Nav */}
      <div className="bg-[#0f0005] border-b border-gold/15 px-5 md:px-10 py-4 flex items-center justify-between">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-gold flex items-center justify-center text-maroon-dark text-xs font-bold font-serif">K</div>
            <span className="text-xs uppercase tracking-[2px] font-bold text-gold">KDCA Admin</span>
          </div>
          <nav className="hidden lg:flex items-center gap-6 text-[11px] tracking-[1.5px] uppercase text-text-muted">
            <Link href="/admin/dashboard" className="hover:text-white transition-colors">Overview</Link>
            <Link href="/admin/players" className="hover:text-white transition-colors">Players</Link>
            <Link href="/admin/bookings" className="hover:text-white transition-colors">Bookings</Link>
            <Link href="/admin/news" className="text-gold font-bold">News Updates</Link>
          </nav>
        </div>
        <button onClick={handleLogout} className="text-[10px] tracking-[1.5px] uppercase font-bold text-red-400 flex items-center gap-1 bg-transparent border border-red-500/30 hover:bg-red-500/10 px-3 py-1.5 rounded-sm cursor-pointer transition-colors">
          <LogOut size={12} /> Logout
        </button>
      </div>

      <div className="py-10 px-5 md:px-10 max-w-7xl mx-auto space-y-8 animate-fade-in">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gold/15 pb-6">
          <div>
            <div className="section-eyebrow !text-left !mb-1">Content Management</div>
            <h1 className="text-3xl text-white font-normal uppercase tracking-[1px] font-serif">
              Academy <span className="text-gold">Updates</span>
            </h1>
          </div>
          <button
            onClick={() => handleOpenModal()}
            className="btn-primary text-xs px-5 py-2.5 flex items-center justify-center gap-2"
          >
            <Plus size={16} /> Add News Item
          </button>
        </div>

        {/* News Table */}
        <div className="bg-[#0f0005] border border-gold/15 rounded-sm overflow-hidden">
          {isLoading ? (
            <div className="p-10 flex justify-center"><RefreshCw size={24} className="text-gold animate-spin" /></div>
          ) : news.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-xs text-text-muted uppercase tracking-[1px]">No news updates found.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gold/10">
                    <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">Date</th>
                    <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">Tag</th>
                    <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">Title</th>
                    <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">Media/Link</th>
                    <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold">Status</th>
                    <th className="px-5 py-3 text-[10px] text-text-muted uppercase tracking-[1px] font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {news.map(item => (
                    <tr key={item.id} className="border-b border-white/5 hover:bg-gold/5 transition-colors">
                      <td className="px-5 py-4 whitespace-nowrap text-text-muted font-mono">{item.date}</td>
                      <td className="px-5 py-4 whitespace-nowrap"><span className="text-[9px] uppercase tracking-[1px] font-bold text-gold bg-gold/10 px-2 py-1 rounded-sm border border-gold/20">{item.tag}</span></td>
                      <td className="px-5 py-4 min-w-[300px] text-white font-medium">{item.title}</td>
                      <td className="px-5 py-4 whitespace-nowrap flex gap-2">
                        {item.image_url && <span title="Has Image"><ImageIcon size={14} className="text-blue-400" /></span>}
                        {item.link && <span title="Has Link"><LinkIcon size={14} className="text-green-400" /></span>}
                        {!item.image_url && !item.link && <span className="text-[10px] text-white/20">—</span>}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        {item.is_published ? (
                          <span className="flex items-center gap-1 text-[10px] text-green-400 uppercase font-bold"><CheckCircle size={12} /> Published</span>
                        ) : (
                          <span className="flex items-center gap-1 text-[10px] text-yellow-500 uppercase font-bold"><Info size={12} /> Draft</span>
                        )}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap text-right">
                        <button onClick={() => handleOpenModal(item)} className="text-text-muted hover:text-gold mr-3 transition-colors bg-transparent border-none cursor-pointer"><Edit2 size={14} /></button>
                        <button onClick={() => handleDelete(item.id)} className="text-text-muted hover:text-red-400 transition-colors bg-transparent border-none cursor-pointer"><Trash2 size={14} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Add/Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/85 backdrop-blur-sm px-4 py-10 overflow-y-auto">
          <div className="bg-[#0f0005] border border-gold/30 rounded-sm p-6 w-full max-w-xl shadow-2xl relative my-auto">
            <button
              onClick={() => setIsModalOpen(false)}
              className="absolute top-4 right-4 text-text-muted hover:text-white bg-transparent border-none cursor-pointer"
            >
              <XCircle size={20} />
            </button>
            
            <h3 className="text-base text-gold uppercase tracking-[1.5px] font-bold text-center mb-6">
              {editingItem ? "Edit News Update" : "Add News Update"}
            </h3>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-1.5 block">Tag / Category *</label>
                  <input
                    type="text"
                    required
                    value={formData.tag}
                    onChange={e => setFormData({ ...formData, tag: e.target.value })}
                    placeholder="e.g. Trials, Registration"
                    className="w-full bg-[#050001] border border-gold/20 rounded-sm py-2.5 px-3 text-xs text-white focus:outline-none focus:border-gold"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-1.5 block">Date *</label>
                  <input
                    type="date"
                    required
                    value={formData.date}
                    onChange={e => setFormData({ ...formData, date: e.target.value })}
                    className="w-full bg-[#050001] border border-gold/20 rounded-sm py-2.5 px-3 text-xs text-white focus:outline-none focus:border-gold"
                  />
                </div>
              </div>
              
              <div>
                <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-1.5 block">Headline / Title *</label>
                <textarea
                  required
                  rows={2}
                  value={formData.title}
                  onChange={e => setFormData({ ...formData, title: e.target.value })}
                  placeholder="Enter the news headline..."
                  className="w-full bg-[#050001] border border-gold/20 rounded-sm py-2.5 px-3 text-xs text-white focus:outline-none focus:border-gold"
                />
              </div>

              <div>
                <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-1.5 block">External Link (Optional)</label>
                <input
                  type="url"
                  value={formData.link}
                  onChange={e => setFormData({ ...formData, link: e.target.value })}
                  placeholder="https://..."
                  className="w-full bg-[#050001] border border-gold/20 rounded-sm py-2.5 px-3 text-xs text-white focus:outline-none focus:border-gold"
                />
                <p className="text-[9px] text-text-muted mt-1">If provided, clicking the news item on the homepage will open this link.</p>
              </div>

              <div>
                <label className="text-[10px] text-text-muted uppercase tracking-[1px] mb-1.5 block">Image URL (Optional)</label>
                <input
                  type="url"
                  value={formData.image_url}
                  onChange={e => setFormData({ ...formData, image_url: e.target.value })}
                  placeholder="https://..."
                  className="w-full bg-[#050001] border border-gold/20 rounded-sm py-2.5 px-3 text-xs text-white focus:outline-none focus:border-gold"
                />
                {formData.image_url && (
                  <div className="mt-2 h-24 bg-[#050001] border border-gold/20 rounded-sm overflow-hidden flex items-center justify-center">
                    <img src={formData.image_url} alt="Preview" className="max-h-full object-cover opacity-80" onError={(e) => (e.currentTarget.style.display = 'none')} />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="is_published"
                  checked={formData.is_published}
                  onChange={e => setFormData({ ...formData, is_published: e.target.checked })}
                  className="accent-gold w-3 h-3 cursor-pointer"
                />
                <label htmlFor="is_published" className="text-xs text-white cursor-pointer">Publish on Homepage immediately</label>
              </div>

              <div className="flex gap-3 pt-4 border-t border-gold/10">
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 btn-outline py-2.5 text-xs">Cancel</button>
                <button type="submit" disabled={isSaving} className="flex-1 btn-primary py-2.5 text-xs">
                  {isSaving ? "Saving..." : "Save News Update"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
